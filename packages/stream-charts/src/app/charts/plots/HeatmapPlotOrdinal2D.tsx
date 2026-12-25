import {useCallback, useEffect, useEffectEvent, useMemo, useRef} from "react";
import {interpolateMagma} from "d3";
import {type AxesAssignment, clipToArea} from "./plot-utils/plot";
import {type OrdinalZoomState, useOrdinalZoomPan} from "./hooks/useOrdinalZoomPan";
import {noop} from "../utils";
import {useChart} from "../hooks/useChart";
import type {HeatmapOrdinal2DTooltipMetadata} from "../tooltips/HeatmapOrdinal2DTooltipContent";
import {
    AxisType,
    type BaseAxis,
    checkAxisType,
    defaultLineStyle,
    type OrdinalStringAxis,
    type SeriesLineStyle,
} from "../axes/axes";
import type {OrdinalAxisRange} from "../axes/OrdinalAxisRange";
import type {CanvasContext} from "../d3types";
import {canvasLocalPoint} from "./plot-utils/hitTesting";
import {latestTimeViewDriverFor} from "../subscriptions/viewDrivers";
import {useDataSource, useDataSourceRunning, useInitialData, useStreamingSettings} from "../hooks/useDataSource";
import type {Ordinal2DChartData} from "../observables/ordinals2d";
import type {OrdinalDatum, OrdinalSeries} from "../series/ordinalSeries";
import {usePlotDimensions} from "../hooks/usePlotDimensions";
import {
    automaticRange,
    type Band,
    bandAt,
    cellsByIndex,
    ordinalCellRectangles,
    type OrdinalRow,
    visibleBands,
    visibleValuesOf,
} from "./plot-utils/ordinalCells";
import type {Aggregation} from "./plot-utils/aggregation";
import type {MissingDataPolicy} from "./plot-utils/missingData";
import {
    interpolatedOrdinalRowsOf,
    type OrdinalBinnedRow,
    ordinalBinnedRowOf,
    type OrdinalCell,
} from "./plot-utils/ordinalBins";
import {isTimeBinSize, pointsInTimeBin, type TimeBin} from "./plot-utils/timeWindow";
import {categoryPlaces, type CellInterpolation} from "./plot-utils/smoothGrid";
import {drawSurfaces, pixelColorsOf, type PlacedGrid, surfacesOf} from "./plot-utils/surfaces";
import {HEATMAP_Z_INDEX} from "./plot-utils/heatmapCells";
import {type Area, drawEmptyCells, EMPTY_CELL_COLOR} from "./plot-utils/emptyCells";

// (one map, rather than a new one for each render, so that the plot isn't updated for each render)
const NO_ASSIGNMENTS = new Map<string, AxesAssignment>()

/**
 * The properties of the {@link HeatmapPlotOrdinal2D}
 */
export interface Props {
    /**
     * The length of the time bin (ms): a cell holds the points of the latest `timeBinSize`, up to the latest point
     * of all the series, so the bin moves along as new data arrives. The data source has to keep the points for at
     * least that long (see its `dropDataAfter`). `Infinity` counts all the points that the data source holds.
     */
    timeBinSize: number
    /**
     * How the points in a cell are turned into the cell's value: `'count'`, `'sum'`, `'mean'`, `'median'`,
     * `'min'`, `'max'`, `'variance'`, `'stdDev'`, or `'latest'` (see {@link AggregationName}), or a function
     * of the cell's points. Give a function that keeps its identity from one render to the next (e.g. define
     * it outside the component), as a new one recalculates all the cells.
     */
    aggregation: Aggregation<OrdinalDatum>
    /**
     * Holds the mapping between a series and the axes it uses. The map's key holds the series name, and
     * the value is an {@link AxesAssignment} holding the IDs of its x-axis and its y-axis (both ordinal).
     * Series without one use the first x- and y-axes.
     */
    axisAssignments?: Map<string, AxesAssignment>
    /** Enables panning, on both axes (default is false) */
    panEnabled?: boolean
    /** Enables zooming, on both axes (default is false) */
    zoomEnabled?: boolean
    /** When true, the shift or control key must be pressed while scrolling to zoom (default is true) */
    zoomKeyModifiersRequired?: boolean
    /** When true, hovering over a cell also highlights its axes. Defaults to `false`. */
    highlightAxesOnMouseOver?: boolean
    /** Hands the caller a function that resets the zoom and pan (see {@link BarPlot}'s identical prop) */
    onZoomReset?: (resetZoom: () => void) => void
    /**
     * The zoom and pan to start from, as last reported by `onZoomStateChange`, so that the zoom survives
     * the plot being unmounted. Only read when the plot mounts.
     */
    zoomState?: OrdinalZoomState
    /** Called with the zoom and pan whenever the user changes them */
    onZoomStateChange?: (zoomState: OrdinalZoomState) => void
    /**
     * Maps a value's place in the value range (0 at the bottom, 1 at the top) to a CSS color. Defaults
     * to d3's `interpolateMagma` (dark for low values, bright for high ones).
     */
    colorInterpolator?: (fraction: number) => string
    /**
     * The values that map to the bottom and top of the colors. Values outside it take the end colors.
     * When absent, the range follows the data (see `autoScalePercentile`).
     */
    valueDomain?: [min: number, max: number]
    /**
     * Without a `valueDomain`, the colors span from 0 to this percentile of the visible values (0 to 1;
     * default 0.99), so that a few very high cells don't wash out the rest. When there are negative
     * values, the bottom is the opposite percentile instead of 0. The range moves smoothly as the data
     * changes.
     */
    autoScalePercentile?: number
    /**
     * What to do about cells without data: `'hatch'` them (the default), or `'interpolate'` their value from the
     * nearest cells with data in their row and in their column (see {@link MissingDataPolicy}). Cells that aren't
     * between cells with data are hatched either way.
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
    /**
     * Whether to fill in the values between the cells' centers, for a smooth surface rather than a grid of
     * rectangles: `'none'` (the default), `'linear'`, or `'smooth'` (see {@link CellInterpolation}). With a
     * small number of `colorLevels`, the surface has bands, like a filled contour plot. Hovering still shows the
     * cells themselves, with their own values.
     */
    interpolation?: CellInterpolation
    /** The number of distinct colors (default 64). A small number (e.g. 10) gives clearly separate bands. */
    colorLevels?: number
    /**
     * Called with the value range the colors span whenever it changes (e.g. to draw a color bar
     * beside the plot): the `valueDomain`, or the automatic range.
     */
    onValueRangeChange?: (range: [min: number, max: number]) => void
}

/**
 * Renders a streaming heatmap whose x- and y-axes are both categories. Each cell is colored by the
 * aggregate of the latest points for its x- and y-category: e.g. their number, or the mean of their values.
 * (For a heatmap of values over time, see {@link HeatmapPlot}, and for one with numeric axes,
 * {@link HeatmapPlotContinuous2D}.)
 *
 * Each series is a row: its name is the y-category, and each of its points (an {@link OrdinalDatum}, held by
 * an {@link Ordinal2DDataSource}) has an x-category (its `ordinal`), a time, and a value. A
 * cell holds the points of the latest `timeBinSize`.
 *
 * A cell without points in that time, or whose aggregate isn't finite, is hatched, or filled in (see `missingData`).
 * Points for categories that aren't on the axes aren't shown.
 *
 * It needs an {@link OrdinalAxis} for x and one for y, and must be a child of the {@link Chart}.
 * Zooming and panning change both axes. Hovering a cell, while the data source is paused, outlines it
 * and shows it in the tooltip (see {@link HeatmapOrdinal2DTooltipContent}).
 *
 * @param props The properties of the heatmap
 * @return `null` (the plot draws onto the chart's canvas)
 * @example
 <Chart dataSource={points} ...>
     <OrdinalAxis axisId="x-axis-1" location={AxisLocation.Bottom} categories={columns} label="to"/>
     <OrdinalAxis axisId="y-axis-1" location={AxisLocation.Left} categories={rows} label="from"/>
     <Tooltip visible={true}><HeatmapOrdinal2DTooltipContent/></Tooltip>
     <HeatmapPlotOrdinal2D timeBinSize={100} aggregation="mean" valueDomain={[-1, 1]} zoomEnabled={true} panEnabled={true}/>
 </Chart>
 */
export function HeatmapPlotOrdinal2D(props: Props): null {
    const {
        chartId,
        canvasContext,
        axes,
        seriesStyles,
        seriesFilter,
        mouse,
    } = useChart<OrdinalDatum, SeriesLineStyle, HeatmapOrdinal2DTooltipMetadata, OrdinalAxisRange, OrdinalStringAxis>()
    const {xAxesState, yAxesState, setAxisAssignments} = axes
    const {mouseOverHandlerFor, mouseLeaveHandlerFor} = mouse
    const {plotDimensions, margin} = usePlotDimensions()

    const dataSource = useDataSource<Ordinal2DChartData, OrdinalDatum, OrdinalSeries>()
    const running = useDataSourceRunning(dataSource)
    const {initialData} = useInitialData<OrdinalDatum>()
    const {windowingTime, dataUpdatePeriod, onUpdateChartTime} = useStreamingSettings()

    const {
        timeBinSize,
        aggregation,
        axisAssignments = NO_ASSIGNMENTS,
        panEnabled = false,
        zoomEnabled = false,
        zoomKeyModifiersRequired = true,
        highlightAxesOnMouseOver = false,
        onZoomReset = noop,
        zoomState,
        onZoomStateChange = noop,
        colorInterpolator = interpolateMagma,
        valueDomain,
        autoScalePercentile = 0.99,
        interpolation = 'none',
        colorLevels: requestedColorLevels = 64,
        missingData = 'hatch',
        emptyCellColor = EMPTY_CELL_COLOR,
        onValueRangeChange = noop,
    } = props
    const colorLevels = Math.max(1, Math.floor(requestedColorLevels))
    // (the range's values, rather than the tuple, so that a tuple literal doesn't update the plot with
    // each render)
    const [domainBottom, domainTop] = valueDomain ?? []

    // the cells of the series that are shown, by the series' name (also those that are off the screen), kept so
    // that a repaint without new points (e.g. for a zoom) doesn't have to calculate them again
    const binnedRef = useRef<Map<string, OrdinalBinnedRow>>(new Map())
    // the rows drawn in the last repaint, for hit-testing the mouse
    const rowsRef = useRef<Array<DrawnRow>>([])
    // the automatic range of the colors (smoothed from repaint to repaint), and the range last reported
    const autoRangeRef = useRef<[number, number] | undefined>(undefined)
    const reportedRef = useRef<[number, number] | undefined>(undefined)
    const hoveredRef = useRef<HoveredCell | undefined>(undefined)
    // tooltips are only shown while the data source is paused (and not while panning)
    const allowTooltipRef = useRef<boolean>(!(dataSource?.running ?? false))
    // the colors, one per level
    const colors = useMemo(
        () => Array.from({length: colorLevels}, (_, i) => colorInterpolator(colorLevels > 1 ? i / (colorLevels - 1) : 1)),
        [colorInterpolator, colorLevels]
    )

    // the smooth surface's colors, as pixels, and the canvas its pixels are put together on
    const pixelColors = useMemo(() => pixelColorsOf(colors), [colors])
    const surfaceRef = useRef<HTMLCanvasElement | undefined>(undefined)

    const axesForSeries = useCallback(
        (seriesName: string) => axesFor(
            seriesName,
            axisAssignments,
            axisId => xAxesState.axisFor(axisId).getOrUndefined(),
            axisId => yAxesState.axisFor(axisId).getOrUndefined()
        ),
        [axisAssignments, xAxesState, yAxesState]
    )

    const draw = useCallback(
        (context: CanvasContext): void => {
            const {context2D} = context
            const pixelRatio = window.devicePixelRatio || 1

            // the visible categories of each axis (all the rows usually share the same axes)
            const columnsByAxis = new Map<OrdinalStringAxis, Map<string, Band>>()
            const rowBandsByAxis = new Map<OrdinalStringAxis, Map<string, Band>>()
            const bandsFor = (
                bandsByAxis: Map<OrdinalStringAxis, Map<string, Band>>,
                axis: OrdinalStringAxis,
                extent: number
            ): Map<string, Band> => {
                const known = bandsByAxis.get(axis)
                if (known !== undefined) return known
                const bands = new Map(visibleBands(axis.scale, extent, pixelRatio).map(band => [band.category, band]))
                bandsByAxis.set(axis, bands)
                return bands
            }

            const bin: TimeBin = {latest: dataSource?.latestTime() ?? -Infinity, binSize: timeBinSize}
            const shown = isTimeBinSize(timeBinSize) ? initialData.filter(({name}) => name.match(seriesFilter)) : []
            const binned = new Map(shown.map(({name, data}) =>
                [name, ordinalBinnedRowOf(binnedRef.current.get(name), data, bin, aggregation)]
            ))
            binnedRef.current = binned
            const filled = missingData === 'interpolate' ? filledRowsOf(binned, axesForSeries) : binned

            const rows: Array<DrawnRow> = []
            shown.forEach(series => {
                const [xAxis, yAxis] = axesForSeries(series.name)
                if (xAxis === undefined || yAxis === undefined) return
                const band = bandsFor(rowBandsByAxis, yAxis, plotDimensions.height).get(series.name)
                if (band === undefined) return
                rows.push({
                    xAxis,
                    yAxis,
                    band,
                    columns: bandsFor(columnsByAxis, xAxis, plotDimensions.width),
                    cells: filled.get(series.name)?.cells ?? [],
                })
            })
            rowsRef.current = rows

            // the colors' range: given, or following the visible values
            let range: [number, number]
            if (domainBottom !== undefined && domainTop !== undefined) {
                range = [domainBottom, domainTop]
            } else {
                const automatic = automaticRange(autoRangeRef.current, visibleValuesOf(rows), autoScalePercentile)
                range = automatic.range
                autoRangeRef.current = range
                // (while paused, nothing else repaints the plot, so keep going until the range settles)
                if (!running && !automatic.settled) context.requestRedraw()
            }
            const bottom = range[0]
            const top = range[1] > bottom ? range[1] : bottom + 1
            const reported = reportedRef.current
            const tolerance = 1e-3 * (top - bottom)
            if (reported === undefined || Math.abs(reported[0] - bottom) > tolerance || Math.abs(reported[1] - top) > tolerance) {
                reportedRef.current = [bottom, top]
                onValueRangeChange([bottom, top])
            }

            context2D.save()
            clipToArea(context, plotDimensions, {x: margin.left, y: margin.top})
            context2D.translate(margin.left, margin.top)
            const surfaces = interpolation === 'none' ? undefined : surfacesOf(
                gridsOf(filled, axesForSeries),
                plotDimensions,
                interpolation
            )
            // (the rows that are filtered out are hidden, rather than missing, so they stay blank)
            // (the edges between two neighboring rows: where one starts, and the other ends)
            const starts = new Set(rows.map(({band}) => band.start))
            const edges = new Set(rows.map(({band}) => band.start + band.size).filter(edge => starts.has(edge)))
            drawEmptyCells(context2D, rows.flatMap(({band, columns}): Array<Area> => {
                const bands = Array.from(columns.values())
                if (bands.length === 0) return []
                const start = Math.min(...bands.map(column => column.start))
                const end = Math.max(...bands.map(column => column.start + column.size))
                // (a smooth surface is made of whole pixels, so its edges can be a fraction of a pixel inside
                // the row's, and the lines would show there, next to a hidden row)
                const above = surfaces === undefined || edges.has(band.start) ? 0 : 1
                const below = surfaces === undefined || edges.has(band.start + band.size) ? 0 : 1
                return [[start, band.start + above, end - start, band.size - above - below]]
            }), emptyCellColor)
            if (surfaces === undefined) {
                ordinalCellRectangles(rows, [bottom, top], colorLevels).forEach((rectangles, level) => {
                    if (rectangles.length === 0) return
                    context2D.fillStyle = colors[level]
                    for (let i = 0; i < rectangles.length; i += 4) {
                        context2D.fillRect(rectangles[i], rectangles[i + 1], rectangles[i + 2], rectangles[i + 3])
                    }
                })
            } else {
                surfaceRef.current ??= document.createElement('canvas')
                drawSurfaces(context2D, surfaceRef.current, surfaces, plotDimensions, [bottom, top], pixelColors)
            }
            // the hovered cell, outlined in its series' highlight color
            const hovered = hoveredRef.current
            const hoveredRow = hovered === undefined ? undefined : rows.find(({band}) => band.category === hovered.y)
            const hoveredColumn = hovered === undefined ? undefined : hoveredRow?.columns.get(hovered.x)
            if (hoveredRow !== undefined && hoveredColumn !== undefined) {
                const style = seriesStyles.get(hoveredRow.band.category)
                context2D.strokeStyle = style?.highlightColor ?? defaultLineStyle().highlightColor
                context2D.lineWidth = style?.highlightWidth ?? 2
                context2D.strokeRect(hoveredColumn.start, hoveredRow.band.start, hoveredColumn.size, hoveredRow.band.size)
            }
            context2D.restore()
        },
        [
            initialData, dataSource, timeBinSize, aggregation,
            seriesFilter, seriesStyles, axesForSeries, plotDimensions, margin.left, margin.top,
            domainBottom, domainTop, autoScalePercentile, colors, colorLevels, missingData, emptyCellColor,
            interpolation, pixelColors,
            onValueRangeChange, running,
        ]
    )

    const validTimeBin = isTimeBinSize(timeBinSize)
    useEffect(
        () => {
            if (!validTimeBin) console.error("HeatmapPlotOrdinal2D's `timeBinSize` must be a positive number")
        },
        [validTimeBin]
    )

    // ends the hover, if there is one: hides the tooltip, and the cell's and axes' highlights
    const endHover = useCallback(
        (): void => {
            const hovered = hoveredRef.current
            if (hovered === undefined) return
            hoveredRef.current = undefined
            mouseLeaveHandlerFor(`tooltip-${chartId}`)?.(hovered.y)
            hovered.xAxis.setHighlighted(false)
            hovered.yAxis.setHighlighted(false)
            canvasContext?.requestRedraw()
        },
        [canvasContext, chartId, mouseLeaveHandlerFor]
    )

    const endCurrentHover = useEffectEvent(() => endHover())

    // new data, or values of another kind, start the automatic color range afresh (declared before the effect
    // that draws them)
    useEffect(
        () => {
            autoRangeRef.current = undefined
            // (the tooltip would show the old cell)
            endCurrentHover()
        },
        [initialData, aggregation, timeBinSize]
    )

    // (the plot repaints from the data source's live series, so new data only needs a redraw)
    useEffect(
        () => {
            if (canvasContext === null) return
            const id = `heatmap-plot-ordinal-2d-${chartId}`
            canvasContext.register(id, draw, HEATMAP_Z_INDEX)
            return (): void => canvasContext.unregister(id)
        },
        [canvasContext, chartId, draw]
    )

    useEffect(() => setAxisAssignments(axisAssignments), [axisAssignments, setAxisAssignments])

    const redraw = useCallback((): void => canvasContext?.requestRedraw(), [canvasContext])

    useOrdinalZoomPan(canvasContext, {
        panEnabled,
        zoomEnabled,
        zoomKeyModifiersRequired,
        axes,
        axisIds: () => {
            const xAxisIds = new Set<string>()
            const yAxisIds = new Set<string>()
            initialData.forEach(({name}) => {
                const [xAxis, yAxis] = axesForSeries(name)
                if (xAxis !== undefined) xAxisIds.add(xAxis.axisId)
                if (yAxis !== undefined) yAxisIds.add(yAxis.axisId)
            })
            return {xAxisIds: Array.from(xAxisIds), yAxisIds: Array.from(yAxisIds)}
        },
        plotDimensions,
        margin,
        redraw,
        // (so that a tooltip isn't left behind while panning)
        onPanStart: () => {
            allowTooltipRef.current = false
            endHover()
        },
        onPanEnd: () => {
            allowTooltipRef.current = !(dataSource?.running ?? false)
        },
        zoomState,
        onZoomStateChange,
        onZoomReset,
    })

    // while the data source runs, redraw as its data arrives, using the current settings (as in the
    // other plots, see `useStreamingTimeAxes`)
    const createViewDriver = useEffectEvent(
        (source: NonNullable<typeof dataSource>) => latestTimeViewDriverFor(
            source,
            windowingTime,
            redraw,
            time => onUpdateChartTime(time),
            dataUpdatePeriod
        )
    )
    useEffect(
        () => {
            if (dataSource === undefined || !running || canvasContext === null) return
            allowTooltipRef.current = false
            endCurrentHover()
            const driver = createViewDriver(dataSource)
            return (): void => {
                driver.unsubscribe()
                allowTooltipRef.current = true
            }
        },
        [dataSource, running, canvasContext]
    )

    // hovering: the cell under the mouse goes to the tooltip (only while paused)
    useEffect(
        () => {
            if (canvasContext === null) return
            const canvas = canvasContext.canvas
            const handleMove = (event: MouseEvent): void => {
                if (!allowTooltipRef.current) return
                const [x, y] = canvasLocalPoint(event, canvas)
                const px = x - margin.left
                const py = y - margin.top
                const inPlot = px >= 0 && px < plotDimensions.width && py >= 0 && py < plotDimensions.height
                const row = inPlot ? rowsRef.current.find(({band}) => bandAt([band], py) !== undefined) : undefined
                const column = row === undefined ? undefined : bandAt(Array.from(row.columns.values()), px)
                const cell = row?.cells.find(({ordinal}) => ordinal === column?.category)
                // (there's nothing to show for a cell without a value)
                if (row === undefined || column === undefined || cell === undefined || !Number.isFinite(cell.value)) {
                    return endHover()
                }

                const hovered = hoveredRef.current
                if (hovered?.x !== column.category || hovered.y !== row.band.category) {
                    endHover()
                    hoveredRef.current = {x: column.category, y: row.band.category, xAxis: row.xAxis, yAxis: row.yAxis}
                    if (highlightAxesOnMouseOver) {
                        const style = seriesStyles.get(row.band.category)
                        row.xAxis.setHighlighted(true, style?.highlightColor)
                        row.yAxis.setHighlighted(true, style?.highlightColor)
                    }
                    canvasContext.requestRedraw()
                }
                mouseOverHandlerFor(`tooltip-${chartId}`)?.(
                    row.band.category,
                    cell.time,
                    {
                        series: pointsOf(binnedRef.current.get(row.band.category), column.category),
                        metadata: {
                            cell,
                            row: inAxisOrder(binnedRef.current.get(row.band.category)?.cells ?? [], row.xAxis),
                            // (all the column's cells, including those that are off the screen, as for the row)
                            column: Array.from(binnedRef.current)
                                .filter(([name]) => axesForSeries(name)[0] === row.xAxis)
                                .flatMap(([, {cells}]) => cells.filter(({ordinal}) => ordinal === column.category))
                        }
                    },
                    [x, y]
                )
            }
            canvas.addEventListener('mousemove', handleMove)
            canvas.addEventListener('mouseleave', endHover)
            return (): void => {
                canvas.removeEventListener('mousemove', handleMove)
                canvas.removeEventListener('mouseleave', endHover)
            }
        },
        [
            canvasContext, chartId, margin, plotDimensions, mouseOverHandlerFor, endHover,
            highlightAxesOnMouseOver, seriesStyles, axesForSeries,
        ]
    )

    useEffect(
        () => {
            if (dataSource === undefined) {
                console.error("HeatmapPlotOrdinal2D requires a data source; set the enclosing Chart's `dataSource` prop")
            }
        },
        [dataSource]
    )

    return null
}

/**
 * A row as last drawn, with its axes
 */
interface DrawnRow extends OrdinalRow {
    xAxis: OrdinalStringAxis
    yAxis: OrdinalStringAxis
}

/**
 * The rows' cells, to be drawn as smooth surfaces: a grid for each pair of axes
 * @param binned The rows' cells, by the name of their series
 * @param axesForSeries Finds a series' axes
 * @return The grids
 */
function gridsOf(
    binned: Map<string, OrdinalBinnedRow>,
    axesForSeries: (seriesName: string) => [OrdinalStringAxis | undefined, OrdinalStringAxis | undefined]
): Array<PlacedGrid> {
    type Row = {category: string, cells: Array<OrdinalCell>}
    const groups: Array<{xAxis: OrdinalStringAxis, yAxis: OrdinalStringAxis, rows: Array<Row>}> = []
    binned.forEach(({cells}, category) => {
        const [xAxis, yAxis] = axesForSeries(category)
        if (xAxis === undefined || yAxis === undefined) return
        const group = groups.find(other => other.xAxis === xAxis && other.yAxis === yAxis)
        if (group === undefined) groups.push({xAxis, yAxis, rows: [{category, cells}]})
        else group.rows.push({category, cells})
    })
    return groups.map(({xAxis, yAxis, rows}) => ({
        grid: cellsByIndex(
            rows,
            xAxis.scale.domain(),
            yAxis.scale.domain()
        ),
        xPlaces: categoryPlaces(xAxis.scale),
        yPlaces: categoryPlaces(yAxis.scale),
    }))
}

/**
 * The hovered cell's x- and y-categories, and its axes
 */
interface HoveredCell {
    x: string
    y: string
    xAxis: OrdinalStringAxis
    yAxis: OrdinalStringAxis
}

/**
 * Fills in the missing values of the rows, from the rows with the same axes
 * @param binned The rows' cells, by the name of their series
 * @param axesForSeries Finds a series' axes
 * @return The rows, with the cells that have an interpolated value
 */
function filledRowsOf(
    binned: Map<string, OrdinalBinnedRow>,
    axesForSeries: (seriesName: string) => [OrdinalStringAxis | undefined, OrdinalStringAxis | undefined]
): Map<string, OrdinalBinnedRow> {
    const groups: Array<{xAxis: OrdinalStringAxis, yAxis: OrdinalStringAxis, rows: Map<string, OrdinalBinnedRow>}> = []
    binned.forEach((row, name) => {
        const [xAxis, yAxis] = axesForSeries(name)
        if (xAxis === undefined || yAxis === undefined) return
        const group = groups.find(other => other.xAxis === xAxis && other.yAxis === yAxis)
        if (group === undefined) groups.push({xAxis, yAxis, rows: new Map([[name, row]])})
        else group.rows.set(name, row)
    })
    return new Map(groups.flatMap(({xAxis, yAxis, rows}) =>
        Array.from(interpolatedOrdinalRowsOf(rows, xAxis.scale.domain(), yAxis.scale.domain()))
    ))
}

/**
 * A row's cells in the order of the x-axis' categories
 */
function inAxisOrder(cells: Array<OrdinalCell>, xAxis: OrdinalStringAxis): Array<OrdinalCell> {
    const byCategory = new Map(cells.map(cell => [cell.ordinal, cell]))
    return xAxis.scale.domain()
        .map(category => byCategory.get(category))
        .filter(cell => cell !== undefined)
}

/**
 * The points in a row's cell
 */
const pointsOf = (row: OrdinalBinnedRow | undefined, category: string): Array<OrdinalDatum> =>
    row === undefined ? [] : pointsInTimeBin(row.data, row.bin).filter(({ordinal}) => ordinal === category)

/**
 * The x- and y-axes (both ordinal) of a series: its assigned ones, or the first ones (`undefined`
 * when they don't exist, e.g. because they haven't been added to the chart yet).
 * @throws Error when either axis isn't ordinal
 */
function axesFor(
    seriesName: string,
    axisAssignments: Map<string, AxesAssignment>,
    xAxisFor: (id: string) => BaseAxis | undefined,
    yAxisFor: (id: string) => BaseAxis | undefined,
): [xAxis: OrdinalStringAxis | undefined, yAxis: OrdinalStringAxis | undefined] {
    const axes = axisAssignments.get(seriesName)
    const xAxis = xAxisFor(axes?.xAxis || "")
    checkAxisType("HeatmapPlotOrdinal2D", "x", xAxis, AxisType.OrdinalString)
    const yAxis = yAxisFor(axes?.yAxis || "")
    checkAxisType("HeatmapPlotOrdinal2D", "y", yAxis, AxisType.OrdinalString)
    return [xAxis as OrdinalStringAxis | undefined, yAxis as OrdinalStringAxis | undefined]
}
