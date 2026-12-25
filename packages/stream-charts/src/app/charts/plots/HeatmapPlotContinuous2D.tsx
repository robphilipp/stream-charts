import {useCallback, useEffect, useEffectEvent, useMemo, useRef} from "react";
import {interpolateMagma} from "d3";
import {type AxesAssignment, clipToArea} from "./plot-utils/plot";
import {type ContinuousZoomState, useContinuousZoomPan} from "./hooks/useContinuousZoomPan";
import {noop, sameItems} from "../utils";
import {useChart} from "../hooks/useChart";
import type {HeatmapContinuous2DTooltipMetadata} from "../tooltips/HeatmapContinuous2DTooltipContent";
import {
    AxisType,
    type BaseAxis,
    checkAxisType,
    defaultLineStyle,
    type ContinuousNumericAxis,
    type SeriesLineStyle,
} from "../axes/axes";
import type {ContinuousAxisRange} from "../axes/ContinuousAxisRange";
import type {CanvasContext} from "../d3types";
import {canvasLocalPoint} from "./plot-utils/hitTesting";
import {latestTimeViewDriverFor} from "../subscriptions/viewDrivers";
import {useDataSource, useDataSourceRunning, useInitialData, useStreamingSettings} from "../hooks/useDataSource";
import type {Continuous2DChartData} from "../observables/continuous2d";
import type {Continuous2DDatum, Continuous2DSeries} from "../series/continuous2DSeries";
import {usePlotDimensions} from "../hooks/usePlotDimensions";
import {automaticRange} from "./plot-utils/ordinalCells";
import {type Aggregation, binIndexOf} from "./plot-utils/aggregation";
import {
    type GridCell,
    interpolatedGridOf,
    type PlacedCell,
    placedCellRectangles,
    placedCells,
    type PointGrid,
    pointGridOf,
} from "./plot-utils/pointGrid";
import {binPlaces, type CellInterpolation} from "./plot-utils/smoothGrid";
import {drawSurfaces, pixelColorsOf, surfacesOf} from "./plot-utils/surfaces";
import type {MissingDataPolicy} from "./plot-utils/missingData";
import {isTimeBinSize, pointsInTimeBin, type TimeBin} from "./plot-utils/timeWindow";
import {HEATMAP_Z_INDEX} from "./plot-utils/heatmapCells";
import {drawEmptyCells, EMPTY_CELL_COLOR} from "./plot-utils/emptyCells";

// (one map, rather than a new one for each render, so that the plot isn't updated for each render)
const NO_ASSIGNMENTS = new Map<string, AxesAssignment>()

/**
 * The properties of the {@link HeatmapPlotContinuous2D}
 */
export interface Props {
    /**
     * The width of the cells, in the units of the x-axis. The cells' edges are at the multiples of it (so one
     * of them is at 0).
     */
    xBinSize: number
    /** The height of the cells, in the units of the y-axis (see `xBinSize`) */
    yBinSize: number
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
     * it outside the component), as a new one recalculates the whole grid.
     */
    aggregation: Aggregation
    /**
     * Holds the mapping between a series and the axes it uses. The map's key holds the series name, and
     * the value is an {@link AxesAssignment} holding the IDs of its x-axis and its y-axis (both continuous).
     * Series without one use the first x- and y-axes. Series with the same axes share a grid.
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
    zoomState?: ContinuousZoomState
    /** Called with the zoom and pan whenever the user changes them */
    onZoomStateChange?: (zoomState: ContinuousZoomState) => void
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
     * between cells with data are hatched either way. So are all of them when there are more
     * than 100,000 cells in view.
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
 * Renders a streaming heatmap of points on a surface, whose x- and y-axes are both numeric. The surface is
 * divided into cells of `xBinSize` by `yBinSize`, and each cell is colored by the aggregate of the points
 * in it: e.g. their number, or the mean or variance of their values. (For a heatmap whose axes are both
 * categories, see {@link HeatmapPlotOrdinal2D}.)
 *
 * The points are {@link Continuous2DDatum}s, held by a {@link Continuous2DDataSource}. A cell holds
 * the points of the latest `timeBinSize`. The points of all the series that the chart's filter lets through (and
 * that have the same axes) go into the same cells. A cell without points, or whose aggregate isn't finite,
 * is hatched, or filled in (see `missingData`).
 *
 * It needs a {@link ContinuousAxis} for x and one for y, and must be a child of the {@link Chart}.
 * Zooming and panning change both axes, within their domains; the cells keep their size, in the axes'
 * units. Hovering a cell, while the data source is paused, outlines it and shows it in the tooltip (see
 * {@link HeatmapContinuous2DTooltipContent}).
 *
 * @param props The properties of the heatmap
 * @return `null` (the plot draws onto the chart's canvas)
 * @example
 <Chart dataSource={points} ...>
     <ContinuousAxis axisId="x-axis-1" location={AxisLocation.Bottom} domain={[0, 15]} label="x (m)"/>
     <ContinuousAxis axisId="y-axis-1" location={AxisLocation.Left} domain={[0, 10]} label="y (m)"/>
     <Tooltip visible={true}><HeatmapContinuous2DTooltipContent/></Tooltip>
     <HeatmapPlotContinuous2D xBinSize={0.5} yBinSize={0.5} timeBinSize={1000} aggregation="mean" zoomEnabled={true} panEnabled={true}/>
 </Chart>
 */
export function HeatmapPlotContinuous2D(props: Props): null {
    const {
        chartId,
        canvasContext,
        axes,
        seriesStyles,
        seriesFilter,
        mouse,
    } = useChart<Continuous2DDatum, SeriesLineStyle, HeatmapContinuous2DTooltipMetadata, ContinuousAxisRange, ContinuousNumericAxis>()
    const {xAxesState, yAxesState, setAxisAssignments} = axes
    const {mouseOverHandlerFor, mouseLeaveHandlerFor} = mouse
    const {plotDimensions, margin} = usePlotDimensions()

    const dataSource = useDataSource<Continuous2DChartData, Continuous2DDatum, Continuous2DSeries>()
    const running = useDataSourceRunning(dataSource)
    const {initialData} = useInitialData<Continuous2DDatum>()
    const {windowingTime, dataUpdatePeriod, onUpdateChartTime} = useStreamingSettings()

    const {
        xBinSize,
        yBinSize,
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

    // the grids drawn in the last repaint (one for each pair of axes), for hit-testing the mouse, and so
    // that a repaint without new points (e.g. for a zoom) doesn't have to put them into cells again
    const gridsRef = useRef<Array<DrawnGrid>>([])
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

            const grids = gridsFor(
                gridsRef.current,
                initialData.filter(({name}) => name.match(seriesFilter)),
                axesForSeries,
                {xBinSize, yBinSize, aggregation, timeBin: {latest: dataSource?.latestTime() ?? -Infinity, binSize: timeBinSize}}
            )
            gridsRef.current = grids
            grids.forEach(drawn => {
                const {grid, xAxis, yAxis, binning, filled} = drawn
                if (missingData === 'hatch') {
                    drawn.shown = grid
                    return
                }
                const x: [number, number] = [xAxis.scale.invert(0), xAxis.scale.invert(plotDimensions.width)]
                const y: [number, number] = [yAxis.scale.invert(0), yAxis.scale.invert(plotDimensions.height)]
                // (it takes a while for a large grid, so only when the grid or the view changed)
                if (filled === undefined || !sameItems(filled.view, [...x, ...y])) {
                    drawn.filled = {
                        view: [...x, ...y],
                        grid: interpolatedGridOf(grid, binning.xBinSize, binning.yBinSize, {x, y}, binning.timeBin.latest),
                    }
                }
                drawn.shown = drawn.filled?.grid ?? grid
            })
            const placed: Array<PlacedCell> = grids.flatMap(({shown, xAxis, yAxis}) =>
                placedCells(shown, xAxis.scale, yAxis.scale, plotDimensions.width, plotDimensions.height, pixelRatio)
            )

            // the colors' range: given, or following the visible values
            let range: [number, number]
            if (domainBottom !== undefined && domainTop !== undefined) {
                range = [domainBottom, domainTop]
            } else {
                const automatic = automaticRange(
                    autoRangeRef.current, placed.map(({cell}) => cell.value), autoScalePercentile
                )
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
            drawEmptyCells(context2D, [[0, 0, plotDimensions.width, plotDimensions.height]], emptyCellColor)
            const surfaces = interpolation === 'none' ? undefined : surfacesOf(
                grids.map(({shown, xAxis, yAxis, binning}) => ({
                    grid: shown,
                    xPlaces: binPlaces(xAxis.scale, binning.xBinSize),
                    yPlaces: binPlaces(yAxis.scale, binning.yBinSize),
                })),
                plotDimensions,
                interpolation
            )
            if (surfaces === undefined) {
                placedCellRectangles(placed, [bottom, top], colorLevels).forEach((rectangles, level) => {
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
            const hoveredCell = hovered?.drawn.shown.get(hovered.row)?.get(hovered.column)
            const hoveredPlace = placed.find(({cell}) => cell === hoveredCell)
            if (hovered !== undefined && hoveredPlace !== undefined) {
                const style = seriesStyles.get(hovered.drawn.series[0].name)
                context2D.strokeStyle = style?.highlightColor ?? defaultLineStyle().highlightColor
                context2D.lineWidth = style?.highlightWidth ?? 2
                context2D.strokeRect(hoveredPlace.x, hoveredPlace.y, hoveredPlace.width, hoveredPlace.height)
            }
            context2D.restore()
        },
        [
            initialData, dataSource, seriesFilter, seriesStyles, axesForSeries, plotDimensions, margin.left, margin.top,
            xBinSize, yBinSize, timeBinSize, aggregation, domainBottom, domainTop, autoScalePercentile, colors, colorLevels, missingData, emptyCellColor,
            interpolation, pixelColors,
            onValueRangeChange, running,
        ]
    )

    // ends the hover, if there is one: hides the tooltip, and the cell's and axes' highlights
    const endHover = useCallback(
        (): void => {
            const hovered = hoveredRef.current
            if (hovered === undefined) return
            hoveredRef.current = undefined
            mouseLeaveHandlerFor(`tooltip-${chartId}`)?.(namesOf(hovered.drawn))
            hovered.drawn.xAxis.setHighlighted(false)
            hovered.drawn.yAxis.setHighlighted(false)
            canvasContext?.requestRedraw()
        },
        [canvasContext, chartId, mouseLeaveHandlerFor]
    )

    const endCurrentHover = useEffectEvent(() => endHover())

    // new data, or values of another kind, start the automatic color range afresh (declared before the
    // effect that draws them)
    useEffect(
        () => {
            autoRangeRef.current = undefined
            // (the tooltip would show the old cell)
            endCurrentHover()
        },
        [initialData, aggregation, xBinSize, yBinSize, timeBinSize]
    )

    // (the plot repaints from the data source's live series, so new data only needs a redraw)
    useEffect(
        () => {
            if (canvasContext === null) return
            const id = `heatmap-plot-continuous-2d-${chartId}`
            canvasContext.register(id, draw, HEATMAP_Z_INDEX)
            return (): void => canvasContext.unregister(id)
        },
        [canvasContext, chartId, draw]
    )

    useEffect(() => setAxisAssignments(axisAssignments), [axisAssignments, setAxisAssignments])

    const redraw = useCallback((): void => canvasContext?.requestRedraw(), [canvasContext])

    useContinuousZoomPan(canvasContext, {
        chartId,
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
                const found = inPlot ? cellAt(gridsRef.current, px, py) : undefined
                if (found === undefined) return endHover()

                const {drawn, row, column, cell} = found
                const seriesNames = namesOf(drawn)
                const hovered = hoveredRef.current
                if (hovered?.drawn !== drawn || hovered.row !== row || hovered.column !== column) {
                    endHover()
                    hoveredRef.current = {drawn, row, column}
                    if (highlightAxesOnMouseOver) {
                        const style = seriesStyles.get(drawn.series[0].name)
                        drawn.xAxis.setHighlighted(true, style?.highlightColor)
                        drawn.yAxis.setHighlighted(true, style?.highlightColor)
                    }
                    canvasContext.requestRedraw()
                }
                mouseOverHandlerFor(`tooltip-${chartId}`)?.(
                    seriesNames,
                    cell.time,
                    {
                        series: pointsIn(drawn, row, column),
                        metadata: {
                            cell,
                            row: Array.from(drawn.grid.get(row)?.values() ?? []).sort((a, b) => a.x[0] - b.x[0]),
                            column: Array.from(drawn.grid.values())
                                .flatMap(cells => cells.get(column) ?? [])
                                .sort((a, b) => a.y[0] - b.y[0]),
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
            highlightAxesOnMouseOver, seriesStyles,
        ]
    )

    useEffect(
        () => {
            if (dataSource === undefined) {
                console.error("HeatmapPlotContinuous2D requires a data source; set the enclosing Chart's `dataSource` prop")
            }
        },
        [dataSource]
    )

    const validTimeBin = isTimeBinSize(timeBinSize)
    useEffect(
        () => {
            if (!validTimeBin) console.error("HeatmapPlotContinuous2D's `timeBinSize` must be a positive number")
        },
        [validTimeBin]
    )

    const validBins = isBinSize(xBinSize) && isBinSize(yBinSize)
    useEffect(
        () => {
            if (!validBins) {
                console.error("HeatmapPlotContinuous2D's `xBinSize` and `yBinSize` must be positive numbers")
            }
        },
        [validBins]
    )

    return null
}

const isBinSize = (size: number): boolean => Number.isFinite(size) && size > 0

/**
 * How points are put into a grid's cells, and turned into their values
 */
interface Binning {
    xBinSize: number
    yBinSize: number
    timeBin: TimeBin
    aggregation: Aggregation
}

/**
 * A grid as last drawn, with what it was made from
 */
interface DrawnGrid {
    xAxis: ContinuousNumericAxis
    yAxis: ContinuousNumericAxis
    /** The series whose points are in the grid (at least one) */
    series: Array<Continuous2DSeries>
    binning: Binning
    /** What the series held when the grid was made (see {@link stampOf}) */
    stamp: Array<unknown>
    grid: PointGrid
    /** The grid as it's shown: with the interpolated cells, if there are any */
    shown: PointGrid
    /** The grid with the interpolated cells, and the edges of the view it was made for */
    filled?: {view: Array<number>, grid: PointGrid}
}

/**
 * The hovered cell: its grid, and the indexes of its y- and x-bins
 */
interface HoveredCell {
    drawn: DrawnGrid
    row: number
    column: number
}

/**
 * Tells whether a series' points have changed. Points are only ever added to the end of a series, and
 * dropped from its start, so its length and its first and last points say it all.
 */
const stampOf = (series: Array<Continuous2DSeries>): Array<unknown> =>
    series.flatMap(({data}) => [data, data.length, data[0], data[data.length - 1]])

/**
 * The grids of the series' points: one for each pair of axes. A grid that's still up to date is used again.
 * @param previous The grids of the last repaint
 * @param series The series to show
 * @param axesForSeries Finds a series' axes
 * @param binning How the points are put into cells
 * @return The grids
 */
function gridsFor(
    previous: Array<DrawnGrid>,
    series: Array<Continuous2DSeries>,
    axesForSeries: (seriesName: string) => [ContinuousNumericAxis | undefined, ContinuousNumericAxis | undefined],
    binning: Binning
): Array<DrawnGrid> {
    const {xBinSize, yBinSize, timeBin, aggregation} = binning
    if (!isBinSize(xBinSize) || !isBinSize(yBinSize) || !isTimeBinSize(timeBin.binSize)) return []

    const groups: Array<Pick<DrawnGrid, 'xAxis' | 'yAxis' | 'series'>> = []
    series.forEach(one => {
        const [xAxis, yAxis] = axesForSeries(one.name)
        if (xAxis === undefined || yAxis === undefined) return
        const group = groups.find(other => other.xAxis === xAxis && other.yAxis === yAxis)
        if (group === undefined) groups.push({xAxis, yAxis, series: [one]})
        else group.series.push(one)
    })
    return groups.map(group => {
        const stamp = stampOf(group.series)
        const known = previous.find(drawn =>
            drawn.xAxis === group.xAxis && drawn.yAxis === group.yAxis &&
            drawn.binning.xBinSize === xBinSize && drawn.binning.yBinSize === yBinSize &&
            drawn.binning.timeBin.latest === timeBin.latest && drawn.binning.timeBin.binSize === timeBin.binSize &&
            drawn.binning.aggregation === aggregation && sameItems(drawn.stamp, stamp)
        )
        if (known !== undefined) return known
        const grid = pointGridOf(group.series.map(({data}) => pointsInTimeBin(data, timeBin)), xBinSize, yBinSize, aggregation)
        return {...group, binning, stamp, grid, shown: grid}
    })
}

/**
 * The names of the series whose points are in a grid
 */
const namesOf = ({series}: DrawnGrid): string => series.map(({name}) => name).join(', ')

/**
 * Finds the cell at a position. (When grids overlap, the one on top.)
 * @return The cell, or `undefined` when there's none there, or it has no value
 */
function cellAt(grids: Array<DrawnGrid>, x: number, y: number): HoveredCell & {cell: GridCell} | undefined {
    for (const drawn of grids.slice().reverse()) {
        const {xAxis, yAxis, shown, binning} = drawn
        const row = binIndexOf(yAxis.scale.invert(y), binning.yBinSize)
        const column = binIndexOf(xAxis.scale.invert(x), binning.xBinSize)
        const cell = shown.get(row)?.get(column)
        if (cell !== undefined && Number.isFinite(cell.value)) return {drawn, row, column, cell}
    }
    return undefined
}

/**
 * The points in a cell, series by series
 */
function pointsIn({series, binning}: DrawnGrid, row: number, column: number): Array<Continuous2DDatum> {
    return series.flatMap(({data}) => pointsInTimeBin(data, binning.timeBin).filter(({x, y}) =>
        binIndexOf(y, binning.yBinSize) === row && binIndexOf(x, binning.xBinSize) === column
    ))
}

/**
 * The x- and y-axes (both continuous) of a series: its assigned ones, or the first ones (`undefined`
 * when they don't exist, e.g. because they haven't been added to the chart yet).
 * @throws Error when either axis isn't continuous
 */
function axesFor(
    seriesName: string,
    axisAssignments: Map<string, AxesAssignment>,
    xAxisFor: (id: string) => BaseAxis | undefined,
    yAxisFor: (id: string) => BaseAxis | undefined,
): [xAxis: ContinuousNumericAxis | undefined, yAxis: ContinuousNumericAxis | undefined] {
    const axes = axisAssignments.get(seriesName)
    const xAxis = xAxisFor(axes?.xAxis || "")
    checkAxisType("HeatmapPlotContinuous2D", "x", xAxis, AxisType.ContinuousNumeric)
    const yAxis = yAxisFor(axes?.yAxis || "")
    checkAxisType("HeatmapPlotContinuous2D", "y", yAxis, AxisType.ContinuousNumeric)
    return [xAxis as ContinuousNumericAxis | undefined, yAxis as ContinuousNumericAxis | undefined]
}
