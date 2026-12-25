import {useCallback, useEffect, useEffectEvent, useRef} from "react";
import * as d3 from "d3";
import type {CanvasContext} from "../../d3types";
import type {ContinuousNumericAxis} from "../../axes/axes";
import type {ContinuousAxisRange} from "../../axes/ContinuousAxisRange";
import type {AxesState} from "../../axes/AxesState";
import type {UseAxesValues} from "../../hooks/useAxes";
import type {Dimensions, Margin} from "../../styling/margins";
import {AxisInterval} from "../../axes/AxisInterval";
import {pannedDomain, zoomedDomain} from "../plot-utils/continuousZoom";
import {useCanvasZoomPan} from "./useCanvasZoomPan";

/**
 * A snapshot of a plot's zoom and pan, for a plot whose x- and y-axes are both numeric. It can be
 * held outside the plot (e.g. in an application store) and handed back to a later instance of the
 * plot, so that navigating away and back doesn't reset the zoom.
 */
export interface ContinuousZoomState {
    /**
     * The cumulative zoom scale (1 when fully zoomed out, and smaller when zoomed in)
     */
    k: number
    /**
     * Maps each axis' ID (x and y) to its zoomed and panned domain
     */
    ranges: Record<string, [start: number, end: number]>
}

/**
 * The options for {@link useContinuousZoomPan}
 */
export interface ContinuousZoomPanOptions {
    chartId: number
    panEnabled: boolean
    zoomEnabled: boolean
    zoomKeyModifiersRequired: boolean
    /** The chart's axes */
    axes: UseAxesValues<ContinuousAxisRange, ContinuousNumericAxis>
    /** The IDs of the plot's x- and y-axes (called for each gesture) */
    axisIds: () => {xAxisIds: Array<string>, yAxisIds: Array<string>}
    plotDimensions: Dimensions
    margin: Margin
    /** Redraws the plot */
    redraw: () => void
    onPanStart: () => void
    onPanEnd: () => void
    /** The zoom to start from (only used when the plot mounts) */
    zoomState?: ContinuousZoomState
    onZoomStateChange: (zoomState: ContinuousZoomState) => void
    onZoomReset: (resetZoom: () => void) => void
}

/** The most a plot can be zoomed in */
const MAX_ZOOM = 20

/**
 * Zooming and panning for a plot whose x- and y-axes are both numeric. Both axes zoom together,
 * around the mouse, and a drag pans both. The plot can't be zoomed out, or panned, past the
 * axes' (original) domains.
 * @param canvasContext The plot's canvas context (`null` until the canvas exists)
 * @param options The axes, the settings, and the callbacks
 */
export function useContinuousZoomPan(canvasContext: CanvasContext | null, options: ContinuousZoomPanOptions): void {
    const {
        chartId, panEnabled, zoomEnabled, zoomKeyModifiersRequired,
        axes, axisIds, plotDimensions, margin, redraw,
        onPanStart, onPanEnd, zoomState, onZoomStateChange, onZoomReset,
    } = options
    const {
        xAxesState, yAxesState, axisRangeFor, setOriginalAxisIntervalFor,
        addAxesRangesUpdateHandler, removeAxesRangesUpdateHandler,
    } = axes

    // the current ranges of the specified axes. (Always read from the chart, which every axis reports
    // its range to, including when the chart is resized.)
    const rangesFor = useCallback(
        (ids: Array<string>): Map<string, ContinuousAxisRange> => {
            const ranges = new Map<string, ContinuousAxisRange>()
            ids.forEach(id => axisRangeFor(id).ifPresent(range => ranges.set(id, range)))
            return ranges
        },
        [axisRangeFor]
    )

    const reportZoomState = (): void => {
        if (canvasContext === null) return
        const {xAxisIds, yAxisIds} = axisIds()
        const ranges: ContinuousZoomState['ranges'] = {}
        rangesFor([...xAxisIds, ...yAxisIds]).forEach((range, id) => {
            ranges[id] = range.current.asTuple()
        })
        onZoomStateChange({k: d3.zoomTransform(canvasContext.canvas).k, ranges})
    }

    // (an axis reports its new range to the chart when it's updated)
    const updateAxes = (
        axesState: AxesState<ContinuousNumericAxis>,
        ids: Array<string>,
        domainFor: (axis: ContinuousNumericAxis, original: AxisInterval) => AxisInterval
    ): void =>
        rangesFor(ids).forEach((range, id) => {
            const axis = axesState.axes.get(id)
            axis?.update(domainFor(axis, range.original), plotDimensions, margin)
        })

    const showOriginalDomains = (): void => {
        const {xAxisIds, yAxisIds} = axisIds()
        updateAxes(xAxesState, xAxisIds, (_, original) => original)
        updateAxes(yAxesState, yAxisIds, (_, original) => original)
    }

    const {setZoomScale, resetZoomTransform} = useCanvasZoomPan(canvasContext, {
        panEnabled,
        zoomEnabled,
        keyModifiersRequired: zoomKeyModifiersRequired,
        // (a numeric axis shows more as the scale goes up: see `invertWheel`)
        scaleExtent: [1 / MAX_ZOOM, 1],
        translateExtent: [[margin.left, margin.top], [plotDimensions.width, plotDimensions.height]],
        onPanStart,
        onPan: (dx, dy) => {
            const {xAxisIds, yAxisIds} = axisIds()
            updateAxes(xAxesState, xAxisIds, ({scale}, original) => pannedDomain(scale, original, dx))
            updateAxes(yAxesState, yAxisIds, ({scale}, original) => pannedDomain(scale, original, dy))
            redraw()
        },
        onPanEnd: () => {
            onPanEnd()
            reportZoomState()
        },
        onZoom: ({factor, k, x, y}) => {
            const {xAxisIds, yAxisIds} = axisIds()
            const zoomTo = (position: number) =>
                ({scale}: ContinuousNumericAxis, original: AxisInterval): AxisInterval =>
                    // (all the way out is exactly the original domain, whatever the rounding on the way)
                    k === 1 ? original : zoomedDomain(scale, original, factor, position)
            updateAxes(xAxesState, xAxisIds, zoomTo(x - margin.left))
            updateAxes(yAxesState, yAxisIds, zoomTo(y - margin.top))
            redraw()
            reportZoomState()
        },
        onZoomReset,
        resetView: () => {
            showOriginalDomains()
            redraw()
        },
    })

    // restores the zoom handed in when the plot mounted, once, as soon as all of its axes exist (they
    // add themselves to the chart after the plot has mounted)
    const pendingRef = useRef<ContinuousZoomState | undefined>(zoomState)
    useEffect(
        () => {
            const pending = pendingRef.current
            if (pending === undefined || canvasContext === null) return
            if (plotDimensions.width <= 0 || plotDimensions.height <= 0) return
            const ids = Object.keys(pending.ranges)
            const ranges = rangesFor(ids)
            const axisFor = (id: string): ContinuousNumericAxis | undefined => xAxesState.axes.get(id) ?? yAxesState.axes.get(id)
            if (ids.some(id => !ranges.has(id) || axisFor(id) === undefined)) return

            ranges.forEach((range, id) => {
                // (within the axis' domain, in case that changed since)
                const {start, end} = range.original
                const [from, to] = pending.ranges[id].map(value => Math.min(end, Math.max(start, value)))
                axisFor(id)?.update(from < to ? AxisInterval.from(from, to) : range.original, plotDimensions, margin)
            })
            // (the ranges and the scale go together: the next zoom step is relative to both)
            setZoomScale(pending.k)
            pendingRef.current = undefined
            redraw()
        },
        [canvasContext, xAxesState, yAxesState, rangesFor, plotDimensions, margin, setZoomScale, redraw]
    )

    // when the application changes an axis' domain, that's the axis' new original domain, and the zoom of
    // all the axes starts over
    const handleNewDomains = useEffectEvent((updates: Map<string, ContinuousAxisRange>): void => {
        updates.forEach((range, id) => setOriginalAxisIntervalFor(id, range.current))
        showOriginalDomains()
        resetZoomTransform()
        reportZoomState()
        redraw()
    })
    useEffect(
        () => {
            const handlerId = `continuous-zoom-pan-${chartId}`
            addAxesRangesUpdateHandler(handlerId, updates => handleNewDomains(updates))
            return (): void => {
                removeAxesRangesUpdateHandler(handlerId)
            }
        },
        [chartId, addAxesRangesUpdateHandler, removeAxesRangesUpdateHandler]
    )
}
