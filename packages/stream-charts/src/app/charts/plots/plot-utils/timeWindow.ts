import type {Series} from "./plot";

/*
    The points that count for the heatmaps without a time axis (see `HeatmapPlotOrdinal2D` and
    `HeatmapPlotContinuous2D`): those of the latest time bin.
 */

/**
 * The time bin whose points make up the cells: it ends at the latest time (inclusive), and starts a bin size
 * before that (exclusive), so it moves along with the data
 */
export interface TimeBin {
    readonly latest: number
    /** The length of the bin (`Infinity` for all the points) */
    readonly binSize: number
}

export const isTimeBinSize = (size: number): boolean => size > 0

/**
 * The points in the time bin
 * @param data The points of a series, in time order
 * @param bin The time bin
 * @return The points, as a plain array (each index into a series' `FastShiftArray` goes through a proxy, which
 * is slow for a great many of them)
 */
export function pointsInTimeBin<D extends {readonly time: number}>(data: Series<D>, {latest, binSize}: TimeBin): Array<D> {
    // (a hair later, so that rounding can't put points that are a bin size apart in the same bin: a tiny part of the
    // bin, or more than the rounding of the times themselves, which matters for times since 1970)
    const hair = Math.min(binSize / 2, Math.max(1e-6 * binSize, 4 * Number.EPSILON * Math.abs(latest)))
    const start = Number.isFinite(latest) && Number.isFinite(binSize) ? latest - binSize + hair : -Infinity
    let low = 0
    let high = data.length
    while (low < high) {
        const mid = (low + high) >>> 1
        if (data[mid].time < start) low = mid + 1
        else high = mid
    }
    const points = data.slice(low)
    return Array.isArray(points) ? points : points.toArray()
}
