/*
    The heatmap's cell arithmetic (see HeatmapPlot.tsx), apart from React and the canvas so it can be tested on its
    own.
 */

/** The times and values of a row's cells: a datum's `x` is the end of its cell (see {@link HeatmapPlot}) */
export interface TimedValue {
    readonly x: number
    readonly y: number
}

/**
 * The duration of cell `i`: the time since the previous datum, or, for the first, `first` (when given) or the
 * gap to the next datum (0 for a row with one datum and no `first`).
 */
export function cellSpan(data: ReadonlyArray<TimedValue>, i: number, first?: number): number {
    if (i > 0) return data[i]!.x - data[i - 1]!.x
    if (first !== undefined) return first
    return data.length > 1 ? data[1]!.x - data[0]!.x : 0
}

/** The index of the first datum whose cell ends at or after `time` (the data in time order): binary search */
export function firstVisibleIndex(data: ReadonlyArray<TimedValue>, time: number): number {
    let lo = 0
    let hi = data.length
    while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (data[mid]!.x < time) lo = mid + 1
        else hi = mid
    }
    return lo
}

/** The index of the cell holding `time` (start exclusive, end inclusive), or -1 when none does */
export function cellIndexAt(data: ReadonlyArray<TimedValue>, time: number, first?: number): number {
    const i = firstVisibleIndex(data, time)
    if (i >= data.length) return -1
    return data[i]!.x - cellSpan(data, i, first) <= time ? i : -1
}

/** The color level (0 to `levels` - 1) of `value` in the range `bottom` to `top`, clamped at the ends */
export function colorLevel(value: number, bottom: number, top: number, levels: number): number {
    if (levels <= 1 || !(top > bottom)) return Math.max(0, levels - 1)
    const level = Math.floor(((value - bottom) / (top - bottom)) * levels)
    return Math.min(levels - 1, Math.max(0, level))
}

/** The `p`-th quantile (0 to 1) of the values (nearest rank), or undefined when there are none */
export function percentile(values: Array<number>, p: number): number | undefined {
    if (values.length === 0) return undefined
    const sorted = Float64Array.from(values).sort()
    const rank = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))
    return sorted[rank]
}

/**
 * The automatic top of the colors after one more repaint: it jumps up to a higher target at once (so new high
 * values never saturate for long) and eases down to a lower one (so it doesn't flicker as cells scroll out).
 */
export function smoothedTop(previous: number | undefined, target: number | undefined, ease = 0.05): number {
    if (target === undefined || !isFinite(target)) return previous ?? 1
    if (previous === undefined || target >= previous) return target
    return previous + (target - previous) * ease
}
