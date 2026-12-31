import * as d3 from "d3";
import type {ScaleContinuousNumeric} from "d3";
import {type Datum, errorBoundsOf} from "../../series/timeSeries";

/**
 * How a plot shows the errors of its points (see `Datum`'s `error`):
 * <ul>
 *     <li><b>bars</b> a vertical bar, with end caps, at each point</li>
 *     <li><b>area</b> a translucent area, between the lower and the upper ends of the errors</li>
 *     <li><b>none</b> not at all</li>
 * </ul>
 */
export type ErrorDisplay = "bars" | "area" | "none"

/**
 * Where a point's error is on screen (in pixels, within the plot area)
 */
export type ErrorSpan = {
    x: number
    // the ends of the error, at the point's lowest and highest values
    lower: number
    upper: number
}

// how far past the end of the axis an error runs whose lower end can't be shown (on a log axis, one
// at or below 0), so that the bar's cap, and the area's edge, are out of sight
const PAST_THE_END = 20

// the most of the space between the points that the bars' caps take up (so there's a gap between them)
const CAP_SHARE = 0.75

/**
 * The values the y-axis has to have room for when the errors are shown: a point's value, and the
 * ends of its error (if it has one)
 * @param datum The point
 * @return The values
 */
export function valuesWithErrors(datum: Datum): Array<number> {
    const bounds = errorBoundsOf(datum)
    return bounds === undefined ? [datum.y] : [datum.y, bounds[0], bounds[1]]
}

/**
 * The on-screen spans of the errors of a series' points, in stretches of consecutive points that
 * have an error (so that an area breaks where they don't). As for the series' line, the first point
 * may be the one just before the visible window; otherwise, points outside of it are left out.
 * @param data The series' points, ordered by x
 * @param startIndex The index of the first point to look at (at most one before the window)
 * @param xScale The scale of the series' x-axis
 * @param yScale The scale of the series' y-axis
 * @param width The width of the plot area (in pixels)
 * @return The stretches of spans (none of which is empty)
 */
export function errorStretches(
    data: { length: number, [index: number]: Datum },
    startIndex: number,
    xScale: ScaleContinuousNumeric<number, number>,
    yScale: ScaleContinuousNumeric<number, number>,
    width: number
): Array<Array<ErrorSpan>> {
    const [low, high] = yScale.range()
    const pastTheEnd = low + Math.sign(low - high) * PAST_THE_END

    const stretches: Array<Array<ErrorSpan>> = []
    let current: Array<ErrorSpan> = []
    const endStretch = (): void => {
        if (current.length > 0) stretches.push(current)
        current = []
    }
    for (let i = startIndex; i < data.length; i++) {
        const datum = data[i]
        const x = xScale(datum.x)
        const offScreen = x > width || (x < 0 && i !== startIndex)
        const bounds = offScreen ? undefined : errorBoundsOf(datum)
        const upper = bounds === undefined ? NaN : yScale(bounds[1])
        // (a point whose own value can't be shown on the axis has no error either)
        if (bounds === undefined || !Number.isFinite(x) || !Number.isFinite(upper) || !Number.isFinite(yScale(datum.y))) {
            endStretch()
            continue
        }
        const lower = yScale(bounds[0])
        current.push({x, lower: Number.isFinite(lower) ? lower : pastTheEnd, upper})
    }
    endStretch()
    return stretches
}

/**
 * The width of the error bars' caps: the requested width, or less when the points are too close
 * together for it, and 0 (no caps) once they'd hardly be wider than the bars
 * @param stretches The spans of the errors
 * @param capWidth The requested width (in pixels)
 * @param lineWidth The width of the bars' lines (in pixels)
 * @return The caps' width (in whole pixels when it's less than requested, so that it holds still
 * while the plot scrolls)
 */
export function capWidthFor(stretches: Array<Array<ErrorSpan>>, capWidth: number, lineWidth: number): number {
    // the mean distance between consecutive points (rather than the smallest, which would jump
    // about as unevenly spaced points come and go)
    let distance = 0
    let intervals = 0
    stretches.forEach(stretch => {
        distance += stretch[stretch.length - 1].x - stretch[0].x
        intervals += stretch.length - 1
    })
    const room = intervals === 0 ? Infinity : Math.floor(CAP_SHARE * distance / intervals)
    const width = Math.min(capWidth, room)
    return width > lineWidth + 1 ? width : 0
}

/**
 * Draws the errors as vertical bars with end caps, in a single stroke
 * @param context The canvas' context (its origin at the plot area's upper left-hand corner)
 * @param stretches The spans of the errors
 * @param color The bars' color
 * @param lineWidth The width of the bars' lines (in pixels)
 * @param capWidth The width of the caps (in pixels; see {@link capWidthFor})
 */
export function drawErrorBars(
    context: CanvasRenderingContext2D,
    stretches: Array<Array<ErrorSpan>>,
    color: string,
    lineWidth: number,
    capWidth: number
): void {
    if (stretches.length === 0) return
    const halfCap = capWidthFor(stretches, capWidth, lineWidth) / 2
    context.beginPath()
    stretches.forEach(stretch => stretch.forEach(({x, lower, upper}) => {
        context.moveTo(x, lower)
        context.lineTo(x, upper)
        if (halfCap > 0) {
            context.moveTo(x - halfCap, lower)
            context.lineTo(x + halfCap, lower)
            context.moveTo(x - halfCap, upper)
            context.lineTo(x + halfCap, upper)
        }
    }))
    context.strokeStyle = color
    context.lineWidth = lineWidth
    context.stroke()
}

/**
 * Draws the errors as a translucent area for each stretch, whose edges are interpolated as the
 * series' line is. A point with an error between points without one has no area, and so is drawn as
 * a bar, as wide as the series' line.
 * @param context The canvas' context (its origin at the plot area's upper left-hand corner)
 * @param stretches The spans of the errors
 * @param color The area's color
 * @param opacity The area's opacity (from 0 to 1)
 * @param interpolation The curve of the area's edges
 * @param lineWidth The width of the series' line (in pixels)
 */
export function drawErrorArea(
    context: CanvasRenderingContext2D,
    stretches: Array<Array<ErrorSpan>>,
    color: string,
    opacity: number,
    interpolation: d3.CurveFactory,
    lineWidth: number
): void {
    if (stretches.length === 0) return
    const area = d3.area<ErrorSpan>()
        .x(span => span.x)
        .y0(span => span.lower)
        .y1(span => span.upper)
        .curve(interpolation)
        .context(context)

    const previousAlpha = context.globalAlpha
    context.globalAlpha = opacity
    context.fillStyle = color
    stretches.forEach(stretch => {
        if (stretch.length === 1) {
            const [{x, lower, upper}] = stretch
            context.fillRect(x - lineWidth / 2, upper, lineWidth, lower - upper)
            return
        }
        context.beginPath()
        area(stretch)
        context.fill()
    })
    context.globalAlpha = previousAlpha
}
