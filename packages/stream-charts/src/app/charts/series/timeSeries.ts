import {type BaseSeries, seriesFrom} from "./baseSeries";

/**
 * The error (uncertainty) of a value, in any of these forms:
 * <ul>
 *     <li>a number, when it's the same in both directions: `2` for ±2</li>
 *     <li>`{minus, plus}`, when it isn't: how far the error reaches below and above the value</li>
 *     <li>`{lower, upper}`: the error's bounds, as values (rather than distances from the value),
 *     such as those of a confidence interval</li>
 * </ul>
 */
export type DatumError =
    | number
    | { readonly minus: number, readonly plus: number }
    | { readonly lower: number, readonly upper: number }

/**
 * An immutable datum object that holds an (x, y) value -- for a time series, a (time, value) pair
 * (e.g. a neuron spike, or a weight)
 */
export interface Datum {
    readonly x: number;
    readonly y: number;
    /**
     * The error of the y-value, if it has one, which the `ScatterPlot` can show as an error bar, or
     * as part of a shaded area (see its `errorDisplay`)
     */
    readonly error?: DatumError;
}

/**
 * Creates a datum from a (time, value) pair
 * @param time The time
 * @param value The value
 * @param [error] The error of the value: `2` for ±2, `{minus: 1, plus: 3}`, or its bounds,
 * `{lower: 9, upper: 13}`
 * @return A {@link Datum} instance with the specified (time, value)
 */
export const datumOf = (time: number, value: number, error?: DatumError): Datum =>
    error === undefined ? {x: time, y: value} : {x: time, y: value, error}

/**
 * The bounds of a datum's error, as values, whichever way the error was specified
 * @param datum The datum
 * @return The lower and upper bounds, or `undefined` when the datum has no error, or one that isn't
 * valid: a distance that's negative, a lower bound above the upper one, or a number that isn't finite
 */
export function errorBoundsOf({y, error}: Datum): [lower: number, upper: number] | undefined {
    if (error === undefined || error === null) return undefined
    if (typeof error !== 'number' && 'lower' in error) {
        const {lower, upper} = error
        return Number.isFinite(lower) && Number.isFinite(upper) && lower <= upper ? [lower, upper] : undefined
    }
    const {minus, plus} = typeof error === 'number' ? {minus: error, plus: error} : error
    const isDistance = (distance: number): boolean => Number.isFinite(distance) && distance >= 0
    return isDistance(minus) && isDistance(plus) ? [y - minus, y + plus] : undefined
}

/**
 * @return An empty datum (its x and y are `NaN`)
 */
export const emptyDatum = (): Datum => ({x: NaN, y: NaN})

/**
 * A series of (time, value) data (e.g. for the scatter and raster plots)
 */
export type TimeSeries = BaseSeries<Datum>


/**
 * Creates a series from the name and the optional array of (x, y) pairs (tuples)
 * @param name The name of the series
 * @param data The optional array of (x, y) pairs (tuples), or (x, y, error) for the points that
 * have an error
 * @return A {@link TimeSeries} that can be used by, e.g., the `ScatterPlot` and the `RasterPlot`
 * @see seriesFrom
 * @see emptySeries
 */
export const timeSeriesFromTuples = (name: string, data: Array<[x: number, y: number, error?: DatumError]> = []): TimeSeries =>
    seriesFrom(name, data.map(([t, y, error]) => datumOf(t, y, error)))


