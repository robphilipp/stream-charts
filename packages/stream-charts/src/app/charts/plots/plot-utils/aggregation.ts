import {median} from "d3";
import type {Continuous2DDatum} from "../../series/continuous2DSeries";

/*
    Turns the points in a heatmap's cell into the cell's value: shared by all the heatmaps.
 */

/**
 * The built-in ways to turn the points in a cell into the cell's value:
 * - `count`: the number of points (whatever their values)
 * - `sum`, `mean`, `median`, `min`, `max`: of the points' values
 * - `variance`, `stdDev`: the sample variance and standard deviation of the points' values, which take at
 *   least two points (a cell with one has no value)
 * - `latest`: the value of the point with the latest time
 *
 * All but `count` leave out points whose value isn't finite (e.g. `NaN`).
 */
export type AggregationName = 'count' | 'sum' | 'mean' | 'median' | 'min' | 'max' | 'variance' | 'stdDev' | 'latest'

/**
 * Turns the points in a cell into the cell's value
 * @param points The points in the cell (at least one). Don't change the array.
 * @return The cell's value (`NaN` when it has none)
 * @template P The type of the points
 */
export type AggregationFunction<P = Continuous2DDatum> = (points: ReadonlyArray<P>) => number

/**
 * How the points in a cell are turned into the cell's value: one of the built-in ways, or a function
 * @template P The type of the points
 */
export type Aggregation<P = Continuous2DDatum> = AggregationName | AggregationFunction<P>

/**
 * How far (in bins) below a bin's start a coordinate can be, and still count as being at its start, to make up for
 * the rounding of floating-point numbers. It's a tiny part of a bin, also for the great numbers of bins there are
 * when the coordinates are times since 1970.
 * @param bin The index of the bin
 * @return The tolerance, as a fraction of a bin
 */
export const binTolerance = (bin: number): number => {
    const bins = Math.max(1, Math.abs(bin))
    return Math.min(0.25, Math.max(4 * Number.EPSILON * bins, Math.min(1e-9 * bins, 1e-6)))
}

/**
 * The bin a coordinate falls in. The bins are the multiples of the bin size: bin 0 starts at 0.
 * @param coordinate The coordinate
 * @param binSize The size of the bins
 * @return The index of the bin
 */
export function binIndexOf(coordinate: number, binSize: number): number {
    const bins = coordinate / binSize
    // (a coordinate that's meant to be on an edge belongs to the bin that starts there, but floating-point
    // division can put it just below: e.g. 0.3 / 0.1 is 2.9999999999999996)
    const nearest = Math.round(bins)
    return Math.abs(bins - nearest) <= binTolerance(bins) ? nearest : Math.floor(bins)
}

/**
 * The running aggregates of a cell's points
 * @template P The type of the points
 */
export interface Tally<P> {
    // all the points
    count: number
    time: number
    // the points with a finite value
    valued: number
    sum: number
    mean: number
    // the sum of the squared differences from the mean (Welford's method, which stays accurate when the
    // values are large compared to their spread)
    squares: number
    min: number
    max: number
    latest: number
    latestTime: number
    // all the values, and the points themselves (only for the aggregations that need them all at once)
    values: Array<number> | undefined
    points: Array<P> | undefined
}

/**
 * Starts the aggregates of a cell
 * @param aggregation How the cell's points will be turned into its value
 * @return The aggregates of no points
 */
export const newTally = <P>(aggregation: Aggregation<P>): Tally<P> => ({
    count: 0, time: -Infinity, valued: 0, sum: 0, mean: 0, squares: 0,
    min: Infinity, max: -Infinity, latest: NaN, latestTime: -Infinity,
    values: aggregation === 'median' ? [] : undefined,
    points: typeof aggregation === 'function' ? [] : undefined,
})

/**
 * Adds a point to the aggregates of its cell
 * @param tally The cell's aggregates
 * @param point The point
 * @param time The point's time
 * @param value The point's value
 */
export function addTo<P>(tally: Tally<P>, point: P, time: number, value: number): void {
    tally.count++
    if (time > tally.time) tally.time = time
    tally.points?.push(point)
    if (!Number.isFinite(value)) return
    tally.values?.push(value)
    tally.valued++
    tally.sum += value
    const difference = value - tally.mean
    tally.mean += difference / tally.valued
    tally.squares += difference * (value - tally.mean)
    if (value < tally.min) tally.min = value
    if (value > tally.max) tally.max = value
    // (of two points at the same time, the one that arrived last)
    if (time >= tally.latestTime) {
        tally.latestTime = time
        tally.latest = value
    }
}

/**
 * Turns the aggregates of a cell's points into the cell's value
 * @param tally The cell's aggregates
 * @param aggregation How the points are turned into the value
 * @return The value (`NaN` when it has none)
 */
export function aggregateOf<P>(tally: Tally<P>, aggregation: Aggregation<P>): number {
    if (typeof aggregation === 'function') return aggregation(tally.points ?? [])
    if (aggregation === 'count') return tally.count
    if (tally.valued === 0) return NaN
    switch (aggregation) {
        case 'sum':
            return tally.sum
        case 'mean':
            return tally.mean
        case 'median':
            return median(tally.values ?? []) ?? NaN
        case 'min':
            return tally.min
        case 'max':
            return tally.max
        case 'variance':
            return tally.valued > 1 ? tally.squares / (tally.valued - 1) : NaN
        case 'stdDev':
            return tally.valued > 1 ? Math.sqrt(tally.squares / (tally.valued - 1)) : NaN
        case 'latest':
            return tally.latest
    }
}
