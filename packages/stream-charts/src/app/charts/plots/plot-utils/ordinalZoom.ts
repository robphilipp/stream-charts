import type {OrdinalAxisRange} from "../../axes/OrdinalAxisRange";
import {AxisInterval} from "../../axes/AxisInterval";

/**
 * The part of an axis that's in view, in a form that doesn't depend on the plot's size: where the
 * (zoomed and panned) axis starts and ends, as fractions of its original length
 */
export type ZoomFractions = [startFraction: number, endFraction: number]

/**
 * @param range An ordinal axis' range
 * @return The current range, as fractions of the original one, or `undefined` when the axis has no length
 */
export function zoomFractionsOf(range: OrdinalAxisRange): ZoomFractions | undefined {
    const extent = range.original.measure()
    if (!(extent > 0)) return undefined
    return [
        (range.current.start - range.original.start) / extent,
        (range.current.end - range.original.start) / extent
    ]
}

/**
 * The inverse of {@link zoomFractionsOf}
 * @param range An ordinal axis' range
 * @param fractions The current range, as fractions of the original one
 * @return The current range
 */
export function intervalFromFractions(range: OrdinalAxisRange, [start, end]: ZoomFractions): AxisInterval {
    const extent = range.original.measure()
    return AxisInterval.from(range.original.start + start * extent, range.original.start + end * extent)
}

/**
 * Pans a (zoomed) axis, stopping where its first or last category reaches the edge of the plot
 * @param range An ordinal axis' range
 * @param delta The distance (px) to pan
 * @return The panned range
 */
export function pannedInterval(range: OrdinalAxisRange, delta: number): AxisInterval {
    const {current, original} = range
    // (at most 0, and at least 0, as a zoomed axis covers the whole plot)
    const least = Math.min(0, original.end - current.end)
    const most = Math.max(0, original.start - current.start)
    const allowed = Math.min(most, Math.max(least, delta))
    return AxisInterval.from(current.start + allowed, current.end + allowed)
}
