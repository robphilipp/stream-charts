import {useCallback, useEffect, useMemo, useRef} from "react";
import {interpolateMagma} from "d3";
import {type AxesAssignment, clipToArea} from "./plot-utils/plot";
import {useStreamingTimeAxes} from "./hooks/useStreamingTimeAxes";
import {useHoveredSeries} from "../hooks/useHoveredSeries";
import {noop} from "../utils";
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
import {cellIndexAt, cellSpan, colorLevel, firstVisibleIndex, percentile, smoothedTop} from "./plot-utils/heatmapCells";

/**
 * The properties of the {@link HeatmapPlot}
 */
export interface Props {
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
    /** The number of distinct colors (default 64): cells are drawn in batches, one per color */
    colorLevels?: number
    /**
     * Called with the value range the colors span whenever it changes (e.g. to draw a color bar
     * beside the plot): the `valueDomain`, or the automatic range.
     */
    onValueRangeChange?: (range: [min: number, max: number]) => void
    /**
     * A cell's duration (in time units) where it can't be told from the data: the first cell of each
     * row. Defaults to the gap between the row's first two values.
     */
    cellDuration?: number
}

/**
 * Renders a streaming heatmap: one row for each series held by the {@link StreamingDataSource}
 * handed to the {@link Chart}, and one cell for each of its values, colored by the value. Each value
 * (a {@link Datum}, `x` its time and `y` its value) stands for the stretch of time since the
 * row's previous value -- a bin ending at `x` -- so binned data (rates, counts, means) plots
 * directly, and the bins needn't all be the same length.
 *
 * Like the {@link RasterPlot}, it plots against a continuous (time) x-axis and an ordinal y-axis
 * whose categories are the series' names, and it must be a child of the {@link Chart}. It never
 * subscribes to the data itself (see {@link ScatterPlot}): its time axes follow the data source
 * through the same view driver as the other time plots. Each repaint draws the visible cells,
 * batched by color. Hovering a cell, while the data source is paused, reports it to the tooltip
 * with the row's values as the metadata, so the {@link HeatmapTooltipContent} shows the cell's
 * row, time bin and value, and the row's values over the window (see {@link HeatmapTooltipContent}).
 *
 * @param props The properties of the heatmap
 * @return `null` (the plot draws onto the chart's canvas)
 * @example
 <Chart dataSource={rates} ...>
     <ContinuousAxis axisId="x-axis-1" location={AxisLocation.Bottom} domain={[0, 5000]} label="t (ms)"/>
     <OrdinalAxis axisId="y-axis-1" location={AxisLocation.Left} categories={rows} label="cells"/>
     <HeatmapPlot valueDomain={[0, 50]} onValueRangeChange={setColorBar}/>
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
        axisAssignments = new Map<string, AxesAssignment>(),
        panEnabled = false,
        zoomEnabled = false,
        zoomKeyModifiersRequired = true,
        withCadence = false,
        highlightAxesOnMouseOver = false,
        onZoomReset = noop,
        colorInterpolator = interpolateMagma,
        valueDomain,
        autoScalePercentile = 0.99,
        colorLevels = 64,
        onValueRangeChange = noop,
        cellDuration,
    } = props

    // the series, read by each repaint (the data source updates them in place), and by name, for hovering
    const dataRef = useRef<Array<TimeSeries>>(initialData.slice())
    const seriesRef = useRef<Map<string, TimeSeries>>(new Map(initialData.map(series => [series.name, series])))
    // the rows drawn in the last repaint, for hit-testing the mouse
    const rowsRef = useRef<Array<DrawnRow>>([])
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
    const palette = useRef<Array<string>>(colors)
    useEffect(
        () => {
            palette.current = colors
            canvasContext?.requestRedraw()
        },
        [colors, canvasContext]
    )

    const updatePlot = useCallback(
        (cc: CanvasContext) => {
            const draw = (context: CanvasContext): void => {
                const {context2D} = context

                // the rows to draw, with their axes and places, and the visible cells' first index
                const rows: Array<DrawnRow> = []
                dataRef.current.forEach(series => {
                    if (!series.name.match(seriesFilter)) return
                    const [xAxis, yAxis] = axesFor(
                        series.name,
                        axisAssignments,
                        axisId => xAxesState.axisFor(axisId).getOrUndefined(),
                        axisId => yAxesState.axisFor(axisId).getOrUndefined()
                    )
                    if (xAxis === undefined || yAxis === undefined) return
                    const y = yAxis.scale(series.name)
                    if (y === undefined) return
                    const start = xAxis.scale.domain()[0] ?? 0
                    rows.push({
                        name: series.name,
                        data: series.data,
                        xAxis,
                        y,
                        height: Math.max(1, yAxis.scale.bandwidth()),
                        from: firstVisibleIndex(series.data, start),
                    })
                })
                rowsRef.current = rows

                // the colors' range: given, or 0 to a percentile of the visible values
                let bottom: number
                let top: number
                if (valueDomain !== undefined) {
                    [bottom, top] = valueDomain
                } else {
                    const visible: Array<number> = []
                    rows.forEach(row => {
                        const end = row.xAxis.scale.domain()[1] ?? Infinity
                        for (let i = row.from; i < row.data.length && row.data[i]!.x - cellSpan(row.data, i, cellDuration) <= end; i++) {
                            const value = row.data[i]!.y
                            if (isFinite(value)) visible.push(value)
                        }
                    })
                    bottom = 0
                    autoTopRef.current = smoothedTop(autoTopRef.current, percentile(visible, autoScalePercentile))
                    top = autoTopRef.current
                }
                if (!(top > bottom)) top = bottom + 1
                const reported = reportedRef.current
                if (reported === undefined || Math.abs(reported[0] - bottom) > 1e-9 || Math.abs(reported[1] - top) > 1e-3 * Math.abs(top)) {
                    reportedRef.current = [bottom, top]
                    onValueRangeChange([bottom, top])
                }

                // the visible cells, batched by color
                const levels: Array<Array<number>> = Array.from({length: colorLevels}, () => [])
                rows.forEach(row => {
                    const scale = row.xAxis.scale
                    const end = scale.domain()[1] ?? Infinity
                    for (let i = row.from; i < row.data.length; i++) {
                        const datum = row.data[i]!
                        const t0 = datum.x - cellSpan(row.data, i, cellDuration)
                        if (t0 > end) break
                        if (!isFinite(datum.y)) continue
                        const x0 = scale(t0)
                        const x1 = scale(datum.x)
                        // (a hair wider, so neighbouring cells don't leave a seam)
                        levels[colorLevel(datum.y, bottom, top, colorLevels)]!.push(x0, row.y, Math.max(1, x1 - x0 + 0.5), row.height)
                    }
                })

                context2D.save()
                clipToArea(context, plotDimensions, {x: margin.left, y: margin.top})
                context2D.translate(margin.left, margin.top)
                levels.forEach((rects, level) => {
                    if (rects.length === 0) return
                    context2D.fillStyle = palette.current[level]!
                    for (let k = 0; k < rects.length; k += 4) {
                        context2D.fillRect(rects[k]!, rects[k + 1]!, rects[k + 2]!, rects[k + 3]!)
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

            cc.register(`heatmap-plot-${chartId}`, draw, 10)
            cc.requestRedraw()
        },
        [
            axisAssignments, chartId, plotDimensions, seriesFilter, seriesStyles, xAxesState, yAxesState,
            hoveredSeriesName, margin.left, margin.top, valueDomain, autoScalePercentile, colorLevels,
            onValueRangeChange, cellDuration,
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
                const time = row?.xAxis.scale.invert(px)
                const index = row !== undefined && time !== undefined ? cellIndexAt(row.data, time, cellDuration) : -1
                if (row === undefined || index < 0) return leave()
                if (lastHoveredRef.current !== undefined && lastHoveredRef.current !== row.name) leave()
                const series = seriesRef.current.get(row.name)
                if (series === undefined) return leave()
                mouseOverHandlerFor(`tooltip-${chartId}`)?.(
                    row.name,
                    Math.round(time!),
                    {series: [row.data[index]!], metadata: {cells: series.data, cellStart: row.data[index]!.x - cellSpan(row.data, index, cellDuration)}},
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
        [canvasContext, chartId, margin, plotDimensions, mouseOverHandlerFor, mouseLeaveHandlerFor, cellDuration]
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

/** A row as last drawn: its data, its time axis, where it is, and the index of its first visible cell */
interface DrawnRow {
    name: string
    data: Array<Datum>
    xAxis: ContinuousNumericAxis
    y: number
    height: number
    from: number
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
