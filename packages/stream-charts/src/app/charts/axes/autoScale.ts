import type {ScaleContinuousNumeric} from "d3";
import {firstIndexAtOrAfter} from "../utils";

/**
 * The auto-scaling settings of a (y-) axis whose domain grows to fit the data plotted against it
 * (see `ContinuousAxis`'s `autoScale`, `autoScaleMin`, `autoScaleMax`, `autoScalePadding`,
 * `autoScaleTighten`, and `autoScaleTightenDelay` props)
 */
export type AutoScale = {
    /**
     * Where the axis' domain starts out: its `domain` prop, clamped to the limits. It's what the
     * domain is restored to when its plot's data is replaced (e.g. on a reset).
     */
    domain: [min: number, max: number]
    /**
     * The smallest value the axis' domain may reach
     */
    min: number
    /**
     * The largest value the axis' domain may reach
     */
    max: number
    /**
     * The fraction of the axis' length left beyond the data's extreme on a side that grows (so
     * the extreme point isn't drawn right on the edge), from 0 to 0.45
     */
    padding: number
    /**
     * When set, the domain also tightens again, back toward its start, when the data on screen no
     * longer needs the room: after there has been room to spare for this long (in milliseconds,
     * of real time). When `undefined`, the domain only ever grows.
     */
    tightenDelay?: number
}

/**
 * Clamps a domain to the auto-scaling limits, so that an auto-scaling axis never starts out past
 * them. (When the domain lies entirely beyond a limit, it collapses onto that limit.)
 * @param domain The domain
 * @param min The smallest value the domain may reach
 * @param max The largest value the domain may reach
 * @return The domain, clamped to the limits
 */
export function clampedDomain(
    domain: [min: number, max: number],
    min: number,
    max: number
): [min: number, max: number] {
    const clamp = (value: number): number => Math.min(max, Math.max(min, value))
    return [clamp(domain[0]), clamp(domain[1])]
}

/**
 * Whether two auto-scaling settings are the same (`undefined` means "not auto-scaling"), as far
 * as where the axis starts and how it grows (so when they differ, the axis starts over). Whether,
 * and when, it tightens doesn't matter: that can change without the axis starting over.
 * @param a The first settings
 * @param b The second settings
 * @return `true` when they're the same; `false` otherwise
 */
export function sameAutoScale(a: AutoScale | undefined, b: AutoScale | undefined): boolean {
    if (a === undefined || b === undefined) return a === b
    return a.domain[0] === b.domain[0] && a.domain[1] === b.domain[1] &&
        a.min === b.min && a.max === b.max && a.padding === b.padding
}

/**
 * Grows an axis' domain to include the specified extent of the data, with the padding beyond it,
 * without going past the auto-scaling limits. A side grows when the data reaches into its padding
 * (not only when the data goes past the edge), so that the data always has the padding's room to
 * spare (until a limit is reached), and it grows so that the data's extreme sits exactly the
 * padding from the edge. The domain only ever grows: an extent that's within the domain, and
 * clear of its padding, leaves the domain as it is. (For tightening it again, see
 * {@link autoScaledDomainAt}.)
 *
 * The padding is applied in the scale's own space (e.g. logarithmically, for a log scale), as a
 * fraction of the axis' length.
 * @param domain The axis' current domain
 * @param extent The [min, max] of the data plotted against the axis, or `undefined` when there's
 * no data
 * @param autoScale The auto-scaling settings (the limits, and the padding)
 * @param scale The axis' scale (only its kind matters: linear, log, ...)
 * @return The grown domain (or the current domain, when there's nothing to grow for)
 */
export function grownDomain(
    domain: [min: number, max: number],
    extent: [min: number, max: number] | undefined,
    autoScale: Pick<AutoScale, 'min' | 'max' | 'padding'>,
    scale: ScaleContinuousNumeric<number, number>
): [min: number, max: number] {
    if (extent === undefined) return domain
    const [domainMin, domainMax] = domain
    const padding = Math.min(0.45, Math.max(0, autoScale.padding))

    // a side grows when the data reaches into its padding (or past its edge). Where the data sits
    // within the current domain is measured in the scale's own space, with a little tolerance, so
    // that an extreme that sits exactly the padding from the edge (as growing leaves it) doesn't
    // grow the domain again by rounding errors on every frame.
    const tolerance = 1e-9
    const current = scale.copy().domain([domainMin, domainMax]).range([0, 1])
    const growsDown = extent[0] < domainMin || current(extent[0]) < padding - tolerance
    const growsUp = extent[1] > domainMax || current(extent[1]) > 1 - padding + tolerance
    if (!growsDown && !growsUp) return domain

    let min = growsDown ? extent[0] : domainMin
    let max = growsUp ? extent[1] : domainMax
    if (padding > 0 && min < max) {
        // the normalized scale over the grown domain, extended on each growing side so that the
        // extreme sits `padding` of the (extended) axis' length from that edge: with n growing
        // sides, each extension e satisfies e / (1 + n e) = padding
        const normalized = scale.copy().domain([min, max]).range([0, 1])
        const growingSides = (growsDown ? 1 : 0) + (growsUp ? 1 : 0)
        const extension = padding / (1 - growingSides * padding)
        if (growsDown) min = normalized.invert(-extension)
        if (growsUp) max = normalized.invert(1 + extension)
    }
    // (never past the limits -- and never shrinking a side, should the domain already be past one)
    return [
        growsDown ? Math.min(domainMin, Math.max(autoScale.min, min)) : domainMin,
        growsUp ? Math.max(domainMax, Math.min(autoScale.max, max)) : domainMax,
    ]
}

// a side starts waiting to tighten when more than this fraction of the axis' length is to spare
const SPARE_ROOM = 0.15
// how fast a side eases to where it's going: it covers all but 5% of the way in three of these (ms)
const EASING_TIME = 170
// the most time a single step covers, so that the axis still moves smoothly after a long pause between
// two redraws (ms)
const LONGEST_STEP = 50
// a side that's this close (as a fraction of the axis' length) has arrived
const ARRIVED = 0.002

/**
 * One side (the min or the max) of an axis that tightens
 */
type TighteningSide = {
    /** Since when there has been room to spare, or `undefined` when there's none */
    spareSince?: number
    /** Whether the side is on its way to where it's going */
    easing: boolean
}

/**
 * How far along an axis' tightening is
 */
export type Tightening = {
    min: TighteningSide
    max: TighteningSide
    /** When the domain was last calculated */
    time: number
}

/**
 * @param time The current time
 * @return The state of an axis that isn't tightening, nor waiting to
 */
export function noTightening(time: number): Tightening {
    return {min: {easing: false}, max: {easing: false}, time}
}

/**
 * Grows the domain until it's settled. (Growing one side makes the axis longer, and so its padding
 * larger, which can then reach the data on the other side.)
 * @param domain The domain to start from
 * @param extent The [min, max] of the data plotted against the axis
 * @param autoScale The auto-scaling settings
 * @param scale The axis' scale
 * @return The settled domain
 */
function settledDomain(
    domain: [min: number, max: number],
    extent: [min: number, max: number],
    autoScale: AutoScale,
    scale: ScaleContinuousNumeric<number, number>
): [min: number, max: number] {
    let settled = domain
    for (let i = 0; i < 20; i++) {
        const next = grownDomain(settled, extent, autoScale, scale)
        if (next[0] === settled[0] && next[1] === settled[1]) break
        settled = next
    }
    return settled
}

/**
 * Calculates the domain at the specified time of an axis that grows, and tightens. It grows at once
 * (see {@link grownDomain}). A side tightens when it has had room to spare for the settings'
 * `tightenDelay`, without a break. It then eases to where the axis would be had it grown from its
 * start to fit just this data (so never tighter than its start), and the other side goes along when
 * it would otherwise be left with room to spare. When a side has to grow, or
 * there's no data, it stops easing, and its wait starts over.
 *
 * The easing follows the time that has passed, rather than how often this is called, and is
 * calculated in the scale's own space (e.g. logarithmically, for a log scale).
 * @param domain The axis' current domain
 * @param extent The [min, max] of the data plotted against the axis, or `undefined` when there's
 * no data
 * @param autoScale The auto-scaling settings
 * @param scale The axis' scale (only its kind matters: linear, log, ...)
 * @param tightening How far along the axis' tightening was
 * @param time The current time (in milliseconds)
 * @return The axis' domain, and how far along its tightening is
 */
export function autoScaledDomainAt(
    domain: [min: number, max: number],
    extent: [min: number, max: number] | undefined,
    autoScale: AutoScale,
    scale: ScaleContinuousNumeric<number, number>,
    tightening: Tightening,
    time: number
): {domain: [min: number, max: number], tightening: Tightening} {
    const {tightenDelay, domain: start} = autoScale
    if (tightenDelay === undefined || extent === undefined) {
        return {domain: grownDomain(domain, extent, autoScale, scale), tightening: noTightening(time)}
    }
    // (data past a limit can't be shown, so it mustn't make the padding on the other side larger)
    const reachable = clampedDomain(extent, autoScale.min, autoScale.max)
    const grown = grownDomain(domain, reachable, autoScale, scale)

    // the grown domain's length is 1, in the scale's own space
    const normalized = scale.copy().domain(grown).range([0, 1])
    // where the axis would be with the specified sides back at their starts (never wider than it is)
    const targetWith = (minFromStart: boolean, maxFromStart: boolean): [min: number, max: number] => {
        const [min, max] = settledDomain(
            [
                minFromStart ? Math.max(grown[0], start[0]) : grown[0],
                maxFromStart ? Math.min(grown[1], start[1]) : grown[1]
            ],
            reachable, autoScale, scale
        )
        return [Math.max(grown[0], min), Math.min(grown[1], max)]
    }

    const sideAt = (side: TighteningSide, grew: boolean, room: number): TighteningSide => {
        if (grew) return {easing: false}
        if (side.easing) return side
        if (!(room > SPARE_ROOM)) return {easing: false}
        const spareSince = side.spareSince ?? time
        return {spareSince, easing: time - spareSince >= tightenDelay}
    }
    const tightest = targetWith(true, true)
    const minRoom = normalized(tightest[0])
    const maxRoom = 1 - normalized(tightest[1])
    let min = sideAt(tightening.min, grown[0] < domain[0], minRoom)
    let max = sideAt(tightening.max, grown[1] > domain[1], maxRoom)
    if (!min.easing && !max.easing) return {domain: grown, tightening: {min, max, time}}

    // the axis gets shorter, so what's to spare on the other side becomes a larger part of it. When
    // that would be enough for it to tighten too, it does so now, rather than after another wait.
    const tightestLength = 1 - minRoom - maxRoom
    if (max.easing && grown[0] === domain[0] && minRoom > SPARE_ROOM * (tightestLength + minRoom)) min = {easing: true}
    if (min.easing && grown[1] === domain[1] && maxRoom > SPARE_ROOM * (tightestLength + maxRoom)) max = {easing: true}

    // (while only one side eases, the other's padding is part of the room it leaves)
    const target = targetWith(min.easing, max.easing)
    const covered = 1 - Math.exp(-Math.min(LONGEST_STEP, Math.max(0, time - tightening.time)) / EASING_TIME)
    const distances = [normalized(target[0]) - normalized(grown[0]), normalized(target[1]) - normalized(grown[1])]
    // (the sides arrive together: each one's padding depends on where the other one is)
    if (distances.every(distance => Math.abs(distance) <= ARRIVED)) {
        return {
            domain: target,
            tightening: {min: min.easing ? {easing: false} : min, max: max.easing ? {easing: false} : max, time}
        }
    }
    const next: [min: number, max: number] = [
        min.easing ? normalized.invert(distances[0] * covered) : grown[0],
        max.easing ? normalized.invert(1 + distances[1] * covered) : grown[1]
    ]
    return {domain: next, tightening: {min, max, time}}
}

// the axes whose domain is being changed step by step, on its way to where it's going
const axesInTransit = new WeakSet<object>()

/**
 * Marks whether an axis' domain is on its way (tightening). The steps along the way aren't reported
 * through the axis' `onAutoScale`: only where it ends up.
 * @param axis The axis
 * @param inTransit Whether its domain is on its way
 */
export function markInTransit(axis: object, inTransit: boolean): void {
    if (inTransit) axesInTransit.add(axis)
    else axesInTransit.delete(axis)
}

/**
 * @param axis The axis
 * @return Whether the axis' domain is on its way (see {@link markInTransit})
 */
export function isInTransit(axis: object): boolean {
    return axesInTransit.has(axis)
}

/**
 * Extends an extent to include the specified value
 * @param extent The extent so far, or `undefined` when there's none yet
 * @param value The value to include
 * @return The extent, including the value
 */
export function extentWith(
    extent: [min: number, max: number] | undefined,
    value: number
): [min: number, max: number] {
    if (extent === undefined) return [value, value]
    return [Math.min(extent[0], value), Math.max(extent[1], value)]
}

/**
 * Calculates the extent (the [min, max]) of the specified values, skipping those the y-scale
 * can't show (e.g. values <= 0 on a log scale, or NaN)
 * @param values The values
 * @param yScale The y-axis' scale
 * @return The extent of the values, or `undefined` when there are none (that can be shown)
 */
export function extentOf(
    values: Iterable<number>,
    yScale: ScaleContinuousNumeric<number, number>
): [min: number, max: number] | undefined {
    let extent: [min: number, max: number] | undefined = undefined
    for (const value of values) {
        if (Number.isFinite(yScale(value))) extent = extentWith(extent, value)
    }
    return extent
}

/**
 * Calculates the extent (the [min, max] of the y-values) of a series' data that's visible within
 * the x-axis' window: the values of the points within the window, and -- when the series is drawn
 * with lines -- the lines' heights where they cross the window's left and right edges (a line from
 * a point just off screen can reach higher, or lower, within the window than any point that's on
 * screen). Values the y-scale can't show (e.g. values <= 0 on a log scale) are skipped.
 *
 * A point can have several values, each drawn as its own line across the points (e.g. an outlier
 * series' value, and its bands' lower and upper bounds), so the crossings are calculated for each.
 * They're calculated in the y-scale's own space (as the lines are drawn), so they're exact for
 * straight lines, on any kind of scale.
 * @param data The series' data, ordered by x
 * @param window The x-axis' [start, end]
 * @param yScale The y-axis' scale
 * @param withLines Whether the series is drawn with lines (rather than just points)
 * @param xOf The point's x-value (defaults to its `x`)
 * @param valuesOf The point's y-values, each drawn as its own line (defaults to its `y`)
 * @return The extent of the visible data, or `undefined` when nothing is visible
 * @template P The type of the data's points
 */
export function visibleExtent<P>(
    data: { length: number, [index: number]: P },
    window: [start: number, end: number],
    yScale: ScaleContinuousNumeric<number, number>,
    withLines: boolean,
    xOf: (point: P) => number = point => (point as { x: number }).x,
    valuesOf: (point: P) => Array<number> = point => [(point as { y: number }).y],
): [min: number, max: number] | undefined {
    const [start, end] = window
    const showable = (value: number): boolean => Number.isFinite(yScale(value))
    // includes the heights where the lines between the two points cross x
    const withCrossings = (
        extent: [min: number, max: number] | undefined,
        from: P,
        to: P,
        x: number
    ): [min: number, max: number] | undefined => {
        const fromValues = valuesOf(from)
        const toValues = valuesOf(to)
        const fraction = xOf(to) === xOf(from) ? 1 : (x - xOf(from)) / (xOf(to) - xOf(from))
        fromValues.forEach((fromValue, index) => {
            const toValue = toValues[index]
            if (toValue === undefined || !showable(fromValue) || !showable(toValue)) return
            const fromY = yScale(fromValue)
            extent = extentWith(extent, yScale.invert(fromY + (yScale(toValue) - fromY) * fraction))
        })
        return extent
    }

    let extent: [min: number, max: number] | undefined = undefined
    let index = firstIndexAtOrAfter(data, start, xOf)

    // the lines entering through the window's left edge
    if (withLines && index > 0 && index < data.length && xOf(data[index]) <= end) {
        extent = withCrossings(extent, data[index - 1], data[index], start)
    }

    // the points within the window
    for (; index < data.length && xOf(data[index]) <= end; index++) {
        valuesOf(data[index]).forEach(value => {
            if (showable(value)) extent = extentWith(extent, value)
        })
    }

    // the lines leaving through the window's right edge (or, when no point is within the window,
    // passing straight across it)
    if (withLines && index > 0 && index < data.length && xOf(data[index - 1]) < end) {
        extent = withCrossings(extent, data[index - 1], data[index], end)
        if (xOf(data[index - 1]) < start) extent = withCrossings(extent, data[index - 1], data[index], start)
    }
    return extent
}

// the warnings already issued (each is only issued once)
const issuedWarnings = new Set<string>()

/**
 * Issues a warning to the console, once (e.g. about auto-scaling settings that are ignored)
 * @param message The warning
 */
export function warnOnce(message: string): void {
    if (issuedWarnings.has(message)) return
    issuedWarnings.add(message)
    console.warn(message)
}

/**
 * Warns (once per axis) about the auto-scaling y-axes of a plot that doesn't support auto-scaling,
 * whose `autoScale` setting is therefore ignored
 * @param plotName The name of the plot (e.g. "BarPlot")
 * @param yAxes The plot's y-axes, by their IDs
 */
export function warnAboutIgnoredAutoScale(plotName: string, yAxes: Map<string, object>): void {
    yAxes.forEach((axis, axisId) => {
        if ((axis as { autoScale?: AutoScale }).autoScale !== undefined) {
            warnOnce(`The ${plotName} doesn't support auto-scaling y-axes, so the "autoScale" setting of y-axis "${axisId}" is ignored`)
        }
    })
}
