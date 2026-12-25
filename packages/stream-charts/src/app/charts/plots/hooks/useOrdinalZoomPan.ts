import {useCallback, useEffect, useRef} from "react";
import * as d3 from "d3";
import type {CanvasContext} from "../../d3types";
import {ordinalAxisZoomHandler, type OrdinalStringAxis} from "../../axes/axes";
import type {OrdinalAxisRange} from "../../axes/OrdinalAxisRange";
import type {AxesState} from "../../axes/AxesState";
import type {UseAxesValues} from "../../hooks/useAxes";
import type {Dimensions, Margin} from "../../styling/margins";
import {intervalFromFractions, pannedInterval, type ZoomFractions, zoomFractionsOf} from "../plot-utils/ordinalZoom";
import {useCanvasZoomPan} from "./useCanvasZoomPan";

/**
 * A snapshot of a plot's zoom and pan, for a plot whose x- and y-axes are both categories. It can be
 * held outside the plot (e.g. in an application store) and handed back to a later instance of the
 * plot, so that navigating away and back doesn't reset the zoom.
 */
export interface OrdinalZoomState {
    /**
     * The cumulative zoom scale (1 when fully zoomed out)
     */
    k: number
    /**
     * Maps each axis' ID (x and y) to its zoomed and panned range, as fractions of its original length,
     * so that the snapshot still fits when the plot has a different size
     */
    ranges: Record<string, ZoomFractions>
}

/**
 * The options for {@link useOrdinalZoomPan}
 */
export interface OrdinalZoomPanOptions {
    panEnabled: boolean
    zoomEnabled: boolean
    zoomKeyModifiersRequired: boolean
    /** The chart's axes */
    axes: UseAxesValues<OrdinalAxisRange, OrdinalStringAxis>
    /** The IDs of the plot's x- and y-axes (called for each gesture) */
    axisIds: () => {xAxisIds: Array<string>, yAxisIds: Array<string>}
    plotDimensions: Dimensions
    margin: Margin
    /** Redraws the plot */
    redraw: () => void
    onPanStart: () => void
    onPanEnd: () => void
    /** The zoom to start from (only used when the plot mounts) */
    zoomState?: OrdinalZoomState
    onZoomStateChange: (zoomState: OrdinalZoomState) => void
    onZoomReset: (resetZoom: () => void) => void
}

/** The most a plot can be zoomed in */
const MAX_ZOOM = 20

/**
 * Zooming and panning for a plot whose x- and y-axes are both categories. Both axes zoom together,
 * around the mouse, and a drag pans both. The plot can't be zoomed out, or panned, past the ends of
 * its axes.
 * @param canvasContext The plot's canvas context (`null` until the canvas exists)
 * @param options The axes, the settings, and the callbacks
 */
export function useOrdinalZoomPan(canvasContext: CanvasContext | null, options: OrdinalZoomPanOptions): void {
    const {
        panEnabled, zoomEnabled, zoomKeyModifiersRequired,
        axes, axisIds, plotDimensions, margin, redraw,
        onPanStart, onPanEnd, zoomState, onZoomStateChange, onZoomReset,
    } = options
    const {xAxesState, yAxesState, axisRangeFor, setAxisIntervalFor, setOriginalAxisIntervalFor} = axes

    // the current ranges of the specified axes. (Always read from the chart, which every axis reports
    // its range to, including when the chart is resized.)
    const rangesFor = useCallback(
        (ids: Array<string>): Map<string, OrdinalAxisRange> => {
            const ranges = new Map<string, OrdinalAxisRange>()
            ids.forEach(id => axisRangeFor(id).ifPresent(range => ranges.set(id, range)))
            return ranges
        },
        [axisRangeFor]
    )

    const reportZoomState = (): void => {
        if (canvasContext === null) return
        const {xAxisIds, yAxisIds} = axisIds()
        const ranges: Record<string, ZoomFractions> = {}
        rangesFor([...xAxisIds, ...yAxisIds]).forEach((range, id) => {
            const fractions = zoomFractionsOf(range)
            if (fractions !== undefined) ranges[id] = fractions
        })
        onZoomStateChange({k: d3.zoomTransform(canvasContext.canvas).k, ranges})
    }

    // (an axis reports its new range to the chart when it's updated)
    const panAxes = (axesState: AxesState<OrdinalStringAxis>, ids: Array<string>, delta: number): void =>
        rangesFor(ids).forEach((range, id) => {
            const axis = axesState.axes.get(id)
            axis?.update(axis.scale.domain(), pannedInterval(range, delta), range.original, plotDimensions, margin)
        })

    const zoomAxes = (axesState: AxesState<OrdinalStringAxis>, ids: Array<string>, k: number, position: number): void =>
        ordinalAxisZoomHandler(ids, margin, setAxisIntervalFor, setOriginalAxisIntervalFor, axesState)(
            k, position, plotDimensions, rangesFor(ids)
        )

    const {setZoomScale} = useCanvasZoomPan(canvasContext, {
        panEnabled,
        zoomEnabled,
        keyModifiersRequired: zoomKeyModifiersRequired,
        scaleExtent: [1, MAX_ZOOM],
        // (as for the bar plot: the wheel zooms the same way as in the plots with continuous axes)
        invertWheel: true,
        translateExtent: [[margin.left, margin.top], [plotDimensions.width, plotDimensions.height]],
        onPanStart,
        onPan: (dx, dy) => {
            const {xAxisIds, yAxisIds} = axisIds()
            panAxes(xAxesState, xAxisIds, dx)
            panAxes(yAxesState, yAxisIds, dy)
            redraw()
        },
        onPanEnd: () => {
            onPanEnd()
            reportZoomState()
        },
        onZoom: ({k, x, y}) => {
            const {xAxisIds, yAxisIds} = axisIds()
            zoomAxes(xAxesState, xAxisIds, k, x - margin.left)
            zoomAxes(yAxesState, yAxisIds, k, y - margin.top)
            redraw()
            reportZoomState()
        },
        onZoomReset,
        resetView: () => {
            const {xAxisIds, yAxisIds} = axisIds()
            rangesFor([...xAxisIds, ...yAxisIds]).forEach((range, id) => {
                const axis = xAxesState.axes.get(id) ?? yAxesState.axes.get(id)
                axis?.update(axis.scale.domain(), range.original, range.original, plotDimensions, margin)
            })
            redraw()
        },
    })

    // restores the zoom handed in when the plot mounted, once, as soon as all of its axes exist (they
    // add themselves to the chart after the plot has mounted)
    const pendingRef = useRef<OrdinalZoomState | undefined>(zoomState)
    useEffect(
        () => {
            const pending = pendingRef.current
            if (pending === undefined || canvasContext === null) return
            if (plotDimensions.width <= 0 || plotDimensions.height <= 0) return
            const ids = Object.keys(pending.ranges)
            const ranges = rangesFor(ids)
            const axisFor = (id: string): OrdinalStringAxis | undefined => xAxesState.axes.get(id) ?? yAxesState.axes.get(id)
            if (ids.some(id => !ranges.has(id) || axisFor(id) === undefined)) return

            ranges.forEach((range, id) => {
                const axis = axisFor(id)
                const current = intervalFromFractions(range, pending.ranges[id])
                axis?.update(axis.scale.domain(), current, range.original, plotDimensions, margin)
            })
            // (the ranges and the scale go together: the next zoom step is relative to both)
            setZoomScale(pending.k)
            pendingRef.current = undefined
            redraw()
        },
        [canvasContext, xAxesState, yAxesState, rangesFor, plotDimensions, margin, setZoomScale, redraw]
    )
}
