import {type BaseSeries} from "./baseSeries";

/**
 * A point on a surface with two numeric axes, with the time it was measured, and its value there
 */
export interface Continuous2DDatum {
    readonly x: number
    readonly y: number
    /** The time of the point (ms) */
    readonly time: number
    /**
     * What was measured at the point. For points that are only events at a place, it's 1, so that their
     * sum is their count.
     */
    readonly value: number
}

/**
 * Creates a point
 * @param x The x-coordinate
 * @param y The y-coordinate
 * @param time The time of the point (ms)
 * @param [value=1] What was measured at the point
 * @return The point
 */
export const continuous2DDatumOf = (x: number, y: number, time: number, value: number = 1): Continuous2DDatum =>
    ({x, y, time, value})

/**
 * A series of points on a surface with two numeric axes, ordered by time
 */
export type Continuous2DSeries = BaseSeries<Continuous2DDatum>
