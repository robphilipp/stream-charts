import {useCallback, useEffect, useMemo, useRef} from "react";
import {interpolateMagma} from "d3";
import {type AxesAssignment, clipToArea} from "./plot-utils/plot";
import {useStreamingTimeAxes} from "./hooks/useStreamingTimeAxes";
import {useHoveredSeries} from "../hooks/useHoveredSeries";
import {noop, sameItems} from "../utils";
import {useChart} from "../hooks/useChart";
import type {HeatmapTooltipMetadata} from "../tooltips/HeatmapTooltipContent";
import type {Datum, TimeSeries} from "../series/timeSeries";
import {
    AxisType,
    type BaseAxis,
    checkAxisType,
    type ContinuousNumericAxis,
    defaultLineStyle,
    type OrdinalStringAxis,
    type SeriesLineStyle,
} from "../axes/axes";
import type {CanvasContext} from "../d3types";
import {canvasLocalPoint} from "./plot-utils/hitTesting";
import {timeSeriesAxisTimes} from "../subscriptions/viewDrivers";
import {useDataSource, useDataSourceRunning, useInitialData} from "../hooks/useDataSource";
import type {TimeSeriesChartData} from "../series/timeSeriesChartData";
import {usePlotDimensions} from "../hooks/usePlotDimensions";
import type {ContinuousAxisRange} from "../axes/ContinuousAxisRange";
import {
    cellRectangles,
    HEATMAP_Z_INDEX,
    type HeatmapRow,
    missingAreas,
    percentile,
    smoothedTop,
    snappedRow,
    visibleCellValues,
} from "./plot-utils/heatmapCells";
import {type Aggregation, binIndexOf} from "./plot-utils/aggregation";
import {
    type BinnedRow,
    binnedRowOf,
    dropCellsBefore,
    heldTimesOf,
    interpolatedRowsOf,
    pointsInBin,
    type VisibleRow,
    visibleRowOf,
} from "./plot-utils/timeCells";
import type {MissingDataPolicy} from "./plot-utils/missingData";
import {drawEmptyCells, EMPTY_CELL_COLOR} from "./plot-utils/emptyCells";

// (one map, rather than a new one for each render, so that the plot isn't updated for each render)
const NO_ASSIGNMENTS = new Map<string, AxesAssignment>()

/**
 * The properties of the {@link HeatmapPlot}
 */
export interface Props {
    /**
     * The length of the time bins, in the units of the time axis (e.g. ms). The bins start at the multiples of it.
     * The points of a row that are in the same bin make up a cell.
     */
    timeBinSize: number
    /**
     * How the points in a cell are turned into the cell's value: `'count'`, `'sum'`, `'mean'`, `'median'`,
     * `'min'`, `'max'`, `'variance'`, `'stdDev'`, or `'latest'` (see {@link AggregationName}), or a function
     * of the cell's points. Give a function that keeps its identity from one render to the next (e.g. define
     * it outside the component), as a new one recalculates all the cells.
     */
    aggregation: Aggregation<Datum>
    /**
     * Holds the mapping between a series and the axes it uses. The map's key holds the series name, and
     * the value is an {@link AxesAssignment} holding the IDs of its x-axis (time, continuous) and its
     * y-axis (the rows, ordinal). Series without one use the first x- and y-axes.
     */
    axisAssignments?: Map<string, AxesAssignment>
    /** Enables panning (default is false) */
    panEnabled?: boolean
    /** Enables zooming (default is false) */
    zoomEnabled?: boolean
    /** When true, the shift or control key must be pressed while scrolling to zoom (default is true) */
    zoomKeyModifiersRequired?: boolean
    /**
     * When true, the time axes scroll smoothly between data updates (see {@link RasterPlot}'s identical
     * prop). Defaults to `false`.
     */
    withCadence?: boolean
    /** When true, hovering over a row also highlights its axes. Defaults to `false`. */
    highlightAxesOnMouseOver?: boolean
    /** Hands the caller a function that resets d3-zoom's state (see {@link ScatterPlot}'s identical prop) */
    onZoomReset?: (resetZoom: () => void) => void
    /**
     * Maps a value's place in the value range (0 at the bottom, 1 at the top) to a CSS color. Defaults
     * to d3's `interpolateMagma` (dark for low values, bright for high ones).
     */
    colorInterpolator?: (fraction: number) => string
    /**
     * The values that map to the bottom and top of the colors. Values outside it take the end colors.
     * When absent, the bottom is 0 and the top follows the data (see `autoScalePercentile`).
     */
    valueDomain?: [min: number, max: number]
    /**
     * Without a `valueDomain`, the top of the colors is this percentile of the visible values (0 to 1;
     * default 0.99), so that a few very high cells don't wash out the rest. It moves smoothly as the
     * data scrolls.
     */
    autoScalePercentile?: number
    /**
     * What to do about cells without data: `'hatch'` them (the default), or `'interpolate'` their value from the
     * nearest cells with data in their row and in their column (see {@link MissingDataPolicy}). Cells that aren't
     * between cells with data are hatched either way. So are all of them when there are more
     * than 400,000 cells in view.
     *
     * Don't interpolate a `'count'` or `'sum'` of events: a cell without points then means that nothing happened, and
     * interpolating would make up events.
     */
    missingData?: MissingDataPolicy
    /**
     * The color of the diagonal lines (and the faint tint behind them) that mark the cells without a value
     * (default: gray). The lines set missing data apart from low values, whatever the color scale. Use
     * `'transparent'` to leave the cells empty. (The cells with a value are drawn over the lines, so they
     * show through a translucent color.)
     */
    emptyCellColor?: string
    /** The number of distinct colors (default 64): cells are drawn in batches, one per color */
    colorLevels?: number
    /**
     * Called with the value range the colors span whenever it changes (e.g. to draw a color bar
     * beside the plot): the `valueDomain`, or the automatic range.
     */
    onValueRangeChange?: (range: [min: number, max: number]) => void
}

/**
 * Renders a streaming heatmap over time: one row for each series held by the {@link StreamingDataSource}
 * handed to the {@link Chart}. Time is cut into bins of the `timeBinSize`, and each bin is a cell,
 * colored by the aggregate of the row's points in it (each a {@link Datum}, `x` its time and `y` its value): e.g.
 * their number, or the mean of their values.
 *
 * A bin without points, or whose aggregate isn't finite, has no value, and is hatched (see `emptyCellColor`).
 * That goes for the bins between the first and the latest point of all the rows, so a row that has gone quiet
 * is hatched, too. (To fill in the gaps instead, see
 * `missingData`.) The latest bin is drawn as it fills up, so its count or sum starts low.
 *
 * Like the {@link RasterPlot}, it plots against a continuous (time) x-axis and an ordinal y-axis
 * whose categories are the series' names, and it must be a child of the {@link Chart}. It never
 * subscribes to the data itself (see {@link ScatterPlot}): its time axes follow the data source
 * through the same view driver as the other time plots. Each repaint draws the visible cells,
 * batched by color. Hovering a cell, while the data source is paused, shows it in the tooltip (see
 * {@link HeatmapTooltipContent}).
 *
 * @param props The properties of the heatmap
 * @return `null` (the plot draws onto the chart's canvas)
 * @example
 <Chart dataSource={readings} ...>
     <ContinuousAxis axisId="x-axis-1" location={AxisLocation.Bottom} domain={[0, 5000]} label="t (ms)"/>
     <OrdinalAxis axisId="y-axis-1" location={AxisLocation.Left} categories={rows} label="cells"/>
     <HeatmapPlot timeBinSize={100} aggregation="mean" valueDomain={[0, 50]} onValueRangeChange={setColorBar}/>
 </Chart>
 */
export function HeatmapPlot(props: Props): null {
    const {
        chartId,
        canvasContext,
        axes,
        seriesStyles,
        seriesFilter,
        mouse,
    } = useChart<Datum, SeriesLineStyle, HeatmapTooltipMetadata, ContinuousAxisRange, ContinuousNumericAxis>()
    const {hoveredSeriesName} = useHoveredSeries()
    const {xAxesState, yAxesState, setAxisAssignments} = axes
    const {mouseOverHandlerFor, mouseLeaveHandlerFor} = mouse
    const {plotDimensions, margin} = usePlotDimensions()

    const dataSource = useDataSource<TimeSeriesChartData, Datum, TimeSeries>()
    const running = useDataSourceRunning(dataSource)
    const {initialData} = useInitialData<Datum>()

    const {
        timeBinSize,
        aggregation,
        axisAssignments = NO_ASSIGNMENTS,
        panEnabled = false,
        zoomEnabled = false,
        zoomKeyModifiersRequired = true,
        withCadence = false,
        highlightAxesOnMouseOver = false,
        onZoomReset = noop,
        colorInterpolator = interpolateMagma,
        valueDomain,
        autoScalePercentile = 0.99,
        colorLevels: requestedColorLevels = 64,
        missingData = 'hatch',
        emptyCellColor = EMPTY_CELL_COLOR,
        onValueRangeChange = noop,
    } = props
    const colorLevels = Math.max(1, Math.floor(requestedColorLevels))
    // (the range's values, rather than the tuple, so that a tuple literal doesn't update the plot with
    // each render)
    const [domainBottom, domainTop] = valueDomain ?? []

    // the series, read by each repaint (the data source updates them in place), and by name, for hovering
    const dataRef = useRef<Array<TimeSeries>>(initialData.slice())
    const seriesRef = useRef<Map<string, TimeSeries>>(new Map(initialData.map(series => [series.name, series])))
    // the rows drawn in the last repaint, for hit-testing the mouse
    const rowsRef = useRef<Array<DrawnRow>>([])
    // the cells of each series, kept from one repaint to the next
    const binnedRef = useRef<Map<string, BinnedRow>>(new Map())
    // the rows with their gaps filled in, for each pair of axes, with what they were made from
    const filledRef = useRef<Array<{madeFrom: Array<unknown>, rows: Array<VisibleRow>}>>([])
    // the automatic top of the colors (smoothed from repaint to repaint), and the range last reported
    const autoTopRef = useRef<number | undefined>(undefined)
    const reportedRef = useRef<[number, number] | undefined>(undefined)
    const lastHoveredRef = useRef<string | undefined>(undefined)
    const allowTooltipRef = useRef<boolean>(!(dataSource?.running ?? false))
    // the colors, one per level
    const colors = useMemo(
        () => Array.from({length: colorLevels}, (_, i) => colorInterpolator(colorLevels > 1 ? i / (colorLevels - 1) : 1)),
        [colorInterpolator, colorLevels]
    )

    const validBinSize = Number.isFinite(timeBinSize) && timeBinSize > 0
    useEffect(
        () => {
            if (!validBinSize) console.error("HeatmapPlot's `timeBinSize` must be a positive number")
        },
        [validBinSize]
    )

    // values of another kind start the automatic color range afresh (declared before the effects that draw them)
    useEffect(
        () => {
            autoTopRef.current = undefined
        },
        [aggregation, timeBinSize]
    )

    const updatePlot = useCallback(
        (cc: CanvasContext) => {
            const draw = (context: CanvasContext): void => {
                const {context2D} = context

                // the series with their axes, and the times of the first and latest points of all the series
                // on each time axis (whether or not they're shown)
                const placed = validBinSize ? dataRef.current.flatMap(series => {
                    const [xAxis, yAxis] = axesFor(
                        series.name,
                        axisAssignments,
                        axisId => xAxesState.axisFor(axisId).getOrUndefined(),
                        axisId => yAxesState.axisFor(axisId).getOrUndefined()
                    )
                    return xAxis === undefined || yAxis === undefined ? [] : [{series, xAxis, yAxis}]
                }) : []
                const heldByAxis = new Map<ContinuousNumericAxis, [first: number, latest: number]>()
                placed.forEach(({series: {data}, xAxis}) => {
                    const times = heldTimesOf(data)
                    if (times === undefined) return
                    const [first, latest] = heldByAxis.get(xAxis) ?? [Infinity, -Infinity]
                    heldByAxis.set(xAxis, [Math.min(first, times[0]), Math.max(latest, times[1])])
                })

                // the rows to draw, with their places and visible cells
                const rows: Array<DrawnRow> = []
                placed.forEach(({series, xAxis, yAxis}) => {
                    const held = heldByAxis.get(xAxis)
                    if (held === undefined || !series.name.match(seriesFilter)) return
                    const y = yAxis.scale(series.name)
                    if (y === undefined) return
                    const binned = binnedRowOf(binnedRef.current.get(series.name), series.data, timeBinSize, aggregation)
                    binnedRef.current.set(series.name, binned)
                    // (its own points: another row that has gone quiet can hold on to much older ones)
                    dropCellsBefore(binned, heldTimesOf(series.data)?.[0] ?? Infinity)
                    const [start, end] = xAxis.scale.domain()
                    rows.push({
                        name: series.name,
                        xAxis,
                        yAxis,
                        xOf: time => xAxis.scale(time),
                        ...snappedRow(y, yAxis.scale.bandwidth(), window.devicePixelRatio || 1),
                        binned,
                        visible: visibleRowOf(binned, [start, end], held),
                    })
                })
                // the gaps are filled in from all the rows with the same axes
                const filled: typeof filledRef.current = []
                if (missingData === 'interpolate') {
                    const groups = new Map<OrdinalStringAxis, Map<ContinuousNumericAxis, Array<DrawnRow>>>()
                    rows.forEach(row => {
                        const byXAxis = groups.get(row.yAxis) ?? new Map<ContinuousNumericAxis, Array<DrawnRow>>()
                        const group = byXAxis.get(row.xAxis) ?? []
                        group.push(row)
                        groups.set(row.yAxis, byXAxis.set(row.xAxis, group))
                    })
                    groups.forEach((byXAxis, yAxis) => byXAxis.forEach((group, xAxis) => {
                        const held = heldByAxis.get(xAxis)
                        if (held === undefined) return
                        const categories = yAxis.scale.domain()
                        const indexes = new Map(categories.map((category, i) => [category, i]))
                        const [start, end] = xAxis.scale.domain()
                        const placedRows = group.map(({name, binned, visible}) => ({index: indexes.get(name) ?? 0, binned, visible}))
                        // (it takes a while for a great many cells, so only when there are other cells in view)
                        const madeFrom = [
                            xAxis, yAxis, categories.length, ...held, binIndexOf(start, timeBinSize), binIndexOf(end, timeBinSize),
                            ...placedRows.flatMap(({index, binned}) => [index, binned, binned.latest]),
                        ]
                        const current = filledRef.current.find(known => sameItems(known.madeFrom, madeFrom)) ??
                            {madeFrom, rows: interpolatedRowsOf(placedRows, categories.length, [start, end], held)}
                        filled.push(current)
                        current.rows.forEach((visible, i) => {
                            group[i].visible = visible
                        })
                    }))
                }
                filledRef.current = filled
                rowsRef.current = rows

                // the colors' range: given, or 0 to a percentile of the visible values
                let bottom = 0
                let top: number
                if (domainBottom !== undefined && domainTop !== undefined) {
                    bottom = domainBottom
                    top = domainTop
                } else {
                    const target = percentile(visibleCellValues(rows), autoScalePercentile)
                    top = smoothedTop(autoTopRef.current, target)
                    autoTopRef.current = top
                    // while the data streams, the top eases down as the new data is drawn. When it's paused,
                    // nothing else would repaint the plot, so keep going until the top gets there
                    // (otherwise the colors would change a little whenever the mouse moves over the plot)
                    if (!running && target !== undefined && top > target) context.requestRedraw()
                }
                if (!(top > bottom)) top = bottom + 1
                const reported = reportedRef.current
                if (reported === undefined || Math.abs(reported[0] - bottom) > 1e-9 || Math.abs(reported[1] - top) > 1e-3 * Math.abs(top)) {
                    reportedRef.current = [bottom, top]
                    onValueRangeChange([bottom, top])
                }

                context2D.save()
                clipToArea(context, plotDimensions, {x: margin.left, y: margin.top})
                context2D.translate(margin.left, margin.top)
                // (the lines scroll along with the cells: they're anchored at time 0)
                drawEmptyCells(context2D, missingAreas(rows), emptyCellColor, rows[0]?.xOf(0))
                cellRectangles(rows, [bottom, top], colorLevels).forEach((rectangles, level) => {
                    if (rectangles.length === 0) return
                    context2D.fillStyle = colors[level]
                    for (let i = 0; i < rectangles.length; i += 4) {
                        context2D.fillRect(rectangles[i], rectangles[i + 1], rectangles[i + 2], rectangles[i + 3])
                    }
                })
                // the hovered row, outlined in its highlight color
                const hovered = rows.find(row => row.name === hoveredSeriesName)
                if (hovered !== undefined) {
                    const style = seriesStyles.get(hovered.name)
                    context2D.strokeStyle = style?.highlightColor ?? defaultLineStyle().highlightColor
                    context2D.lineWidth = style?.highlightWidth ?? 2
                    context2D.strokeRect(0, hovered.y, plotDimensions.width, hovered.height)
                }
                context2D.restore()
            }

            cc.register(`heatmap-plot-${chartId}`, draw, HEATMAP_Z_INDEX)
            cc.requestRedraw()
        },
        [
            axisAssignments, chartId, plotDimensions, seriesFilter, seriesStyles, xAxesState, yAxesState,
            hoveredSeriesName, margin.left, margin.top, domainBottom, domainTop, autoScalePercentile, colors,
            colorLevels, missingData, emptyCellColor, onValueRangeChange, timeBinSize, aggregation, validBinSize, running,
        ]
    )

    // the time axes: their ranges, the view driver, panning and zooming (as the other time plots)
    useStreamingTimeAxes<TimeSeriesChartData, Datum>({
        canvasContext,
        dataSource,
        running,
        initialData,
        timeOf: datum => datum.x,
        axisTimesFor: timeSeriesAxisTimes(axisAssignments, xAxesState),
        axisAssignments,
        updatePlot,
        onDataReset: () => {
            dataRef.current = initialData.slice() as Array<TimeSeries>
            seriesRef.current = new Map(initialData.map(series => [series.name, series as TimeSeries]))
            binnedRef.current = new Map()
            autoTopRef.current = undefined
        },
        allowTooltipRef,
        panEnabled,
        zoomEnabled,
        zoomKeyModifiersRequired,
        onZoomReset,
        withCadence,
        highlightAxesOnMouseOver,
    })

    useEffect(() => setAxisAssignments(axisAssignments), [axisAssignments, setAxisAssignments])

    // hovering: the cell under the mouse goes to the tooltip (only while paused)
    useEffect(
        () => {
            if (!canvasContext) return
            const canvas = canvasContext.canvas
            const leave = (): void => {
                if (lastHoveredRef.current !== undefined) {
                    mouseLeaveHandlerFor(`tooltip-${chartId}`)?.(lastHoveredRef.current)
                    lastHoveredRef.current = undefined
                }
            }
            const handleMove = (event: MouseEvent): void => {
                if (!allowTooltipRef.current) return
                const [x, y] = canvasLocalPoint(event, canvas)
                const px = x - margin.left
                const py = y - margin.top
                const row = px >= 0 && px <= plotDimensions.width
                    ? rowsRef.current.find(r => py >= r.y && py < r.y + r.height)
                    : undefined
                const series = row !== undefined ? seriesRef.current.get(row.name) : undefined
                if (row === undefined || series === undefined) return leave()

                // (there's nothing to show for a cell without a value, or for the rest of the latest bin)
                const time = row.xAxis.scale.invert(px)
                const cell = row.visible.cells.find(({start, end}) => time >= start && time < end)
                if (cell === undefined) return leave()

                if (lastHoveredRef.current !== row.name) leave()
                mouseOverHandlerFor(`tooltip-${chartId}`)?.(
                    row.name,
                    Math.round(time),
                    {
                        series: pointsInBin(series.data, binIndexOf(cell.start, row.binned.binSize), row.binned.binSize),
                        metadata: {cell, cells: Array.from(row.binned.cells.values())}
                    },
                    [x, y]
                )
                lastHoveredRef.current = row.name
            }
            canvas.addEventListener('mousemove', handleMove)
            canvas.addEventListener('mouseleave', leave)
            return (): void => {
                canvas.removeEventListener('mousemove', handleMove)
                canvas.removeEventListener('mouseleave', leave)
            }
        },
        [canvasContext, chartId, margin, plotDimensions, mouseOverHandlerFor, mouseLeaveHandlerFor]
    )

    useEffect(
        () => {
            if (dataSource === undefined) {
                console.error("HeatmapPlot requires a data source; set the enclosing Chart's `dataSource` prop")
            }
        },
        [dataSource]
    )

    // unregister the draw function on unmount
    useEffect(
        () => (): void => {
            canvasContext?.unregister(`heatmap-plot-${chartId}`)
        },
        [canvasContext, chartId]
    )

    return null
}

/**
 * A row as last drawn, with its series' name, time axis, and all of its cells
 */
interface DrawnRow extends HeatmapRow {
    name: string
    xAxis: ContinuousNumericAxis
    yAxis: OrdinalStringAxis
    binned: BinnedRow
}

/**
 * The x- (time, continuous) and y- (rows, ordinal) axes of a series: its assigned ones, or the first
 * ones (either is actually `undefined` when it isn't found, despite the type).
 * @throws Error when the x-axis isn't continuous, or the y-axis isn't ordinal
 */
function axesFor(
    seriesName: string,
    axisAssignments: Map<string, AxesAssignment>,
    xAxisFor: (id: string) => BaseAxis | undefined,
    yAxisFor: (id: string) => BaseAxis | undefined,
): [xAxis: ContinuousNumericAxis, yAxis: OrdinalStringAxis] {
    const axes = axisAssignments.get(seriesName)
    const xAxis = xAxisFor(axes?.xAxis || "")
    checkAxisType("HeatmapPlot", "x", xAxis, AxisType.ContinuousNumeric)
    const yAxis = yAxisFor(axes?.yAxis || "")
    checkAxisType("HeatmapPlot", "y", yAxis, AxisType.OrdinalString)
    return [xAxis as ContinuousNumericAxis, yAxis as OrdinalStringAxis]
}
