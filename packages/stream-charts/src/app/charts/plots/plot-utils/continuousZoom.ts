import type {ScaleContinuousNumeric} from "d3";
import {AxisInterval} from "../../axes/AxisInterval";

/*
    Zooming and panning a numeric axis within its original domain. The arithmetic is done in pixels,
    rather than in the axis' own numbers, so that it's right for any scale (e.g. a logarithmic one).
 */

type Scale = ScaleContinuousNumeric<number, number>

/**
 * The domain for a stretch of the axis, moved so that it's within the original domain
 * @param scale The axis' scale
 * @param original The axis' original domain, which is the most it can show
 * @param start One end of the stretch (px, on the current scale)
 * @param end The other end of the stretch
 * @return The domain
 */
function domainWithin(scale: Scale, original: AxisInterval, start: number, end: number): AxisInterval {
    const [originalStart, originalEnd] = original.asTuple()
    const a = scale(originalStart)
    const b = scale(originalEnd)
    // (a y-axis' pixels run the other way)
    const least = Math.min(a, b)
    const most = Math.max(a, b)
    const size = Math.abs(end - start)
    if (!(size < most - least)) return original

    const low = Math.min(most - size, Math.max(least, Math.min(start, end)))
    // (exactly the original end when it's there, so that rounding doesn't lose the axis' last tick)
    const valueAt = (pixel: number): number =>
        Math.abs(pixel - a) < 1e-6 ? originalStart : Math.abs(pixel - b) < 1e-6 ? originalEnd : scale.invert(pixel)
    const [first, last] = [valueAt(low), valueAt(low + size)]
    return AxisInterval.from(Math.min(first, last), Math.max(first, last))
}

/**
 * Zooms an axis around a position, as far as its original domain allows
 * @param scale The axis' scale
 * @param original The axis' original domain
 * @param factor How much more the axis will show: below 1 to zoom in, and above 1 to zoom out
 * @param position The position (px) that stays where it is
 * @return The zoomed domain
 */
export function zoomedDomain(scale: Scale, original: AxisInterval, factor: number, position: number): AxisInterval {
    const [start, end] = scale.range()
    return domainWithin(scale, original, position + (start - position) * factor, position + (end - position) * factor)
}

/**
 * Pans an axis, stopping at the ends of its original domain
 * @param scale The axis' scale
 * @param original The axis' original domain
 * @param delta The distance (px) that the plot is dragged
 * @return The panned domain
 */
export function pannedDomain(scale: Scale, original: AxisInterval, delta: number): AxisInterval {
    const [start, end] = scale.range()
    return domainWithin(scale, original, start - delta, end - delta)
}
