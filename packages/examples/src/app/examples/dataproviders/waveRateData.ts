import {
    initialTimeSeriesChartData,
    seriesFrom,
    type Datum,
    type TimeSeries,
    type TimeSeriesChartData,
} from "stream-charts";
import {interval, Observable} from "rxjs";
import {filter, map} from "rxjs/operators";
import {waveAt} from "./waveData.ts";

/*
    for the StreamingHeatmapChart

    The firing rates of rows of simulated neurons, as waves of activity pass over them. They're the same
    waves as in the 2D heatmap example (see waveData.ts), which shows them moving over a whole surface.
    Here, we see them from one place on that surface: the neurons are the column down its middle, and the
    heatmap shows what happens to them over time.
 */

/** The default length of the time bins (ms) */
export const DEFAULT_BIN_SIZE = 25

/** The value for the top of the colors (Hz): the highest rate there can be */
export const TOP_RATE = 50

// where the neurons' column is on the waves' surface (from 0, the left, to 1, the right)
const COLUMN = 0.5

// the longest time step (ms) at which the waves are sampled within a bin
const SAMPLE_MS = 25

/**
 * The rows' mean firing rates over a time bin
 * @param numRows The number of rows, which are spread evenly from the top to the bottom of the surface
 * @param start The start of the bin (ms)
 * @param end The end of the bin (ms)
 * @return The rate (Hz) of each row, from 0 (at the waves' lowest) to {@link TOP_RATE} (at their highest)
 */
export function ratesFor(numRows: number, start: number, end: number): Array<number> {
    const samples = Math.max(1, Math.ceil((end - start) / SAMPLE_MS))
    return Array.from({length: numRows}, (_, row) => {
        let sum = 0
        for (let i = 0; i < samples; i++) {
            sum += waveAt(COLUMN, (row + 0.5) / numRows, start + (i + 0.5) * (end - start) / samples)
        }
        // (the waves' heights are from -1 to 1)
        return TOP_RATE * (1 + sum / samples) / 2
    })
}

/**
 * The data for successive time bins
 * @param numRows The number of rows
 * @param startTime The start of the first bin (ms)
 * @param binSize The length of each bin (ms)
 * @param numBins The number of bins
 * @return For each row, a datum for each bin, whose time is the *end* of the bin
 */
function binsFor(numRows: number, startTime: number, binSize: number, numBins: number): Array<Array<Datum>> {
    const rows: Array<Array<Datum>> = Array.from({length: numRows}, () => [])
    for (let bin = 0; bin < numBins; bin++) {
        const start = startTime + bin * binSize
        const end = start + binSize
        ratesFor(numRows, start, end).forEach((rate, row) => rows[row].push({x: end, y: rate}))
    }
    return rows
}

/**
 * Creates initial (static) rates for the specified series, starting at time 0
 * @param seriesNames The names of the series (the rows, top to bottom)
 * @param binSize The length of each time bin (ms)
 * @param duration The time the data spans (ms), rounded up to whole bins
 * @return The initial rates, one series for each name
 */
export function initialRateData(seriesNames: Array<string>, binSize: number, duration: number): Array<TimeSeries> {
    const rows = binsFor(seriesNames.length, 0, binSize, Math.ceil(duration / binSize))
    return seriesNames.map((name, row) => seriesFrom<Datum>(name, rows[row]))
}

/**
 * Creates an observable of firing rates: one for each series and time bin. Each update hands over the
 * bins that ended since the previous one, which may be several (when the bins are shorter than the time
 * between updates), or none (when they are longer), in which case nothing is emitted. It carries on from
 * the latest of the series' data.
 * @param series The current series
 * @param updatePeriod The time between updates (ms)
 * @param binSize The length of each time bin (ms)
 * @return An observable of the rates
 */
export function rateDataObservable(
    series: Array<TimeSeries>,
    updatePeriod: number,
    binSize: number
): Observable<TimeSeriesChartData> {
    const names = series.map(({name}) => name)
    const startTime = Math.max(0, initialTimeSeriesChartData(series).maxTime)
    // the bins that have ended follow from the elapsed wall-clock time, rather than from a count of the
    // ticks, for the reason explained in randomSpikeDataObservable. A late tick (e.g. browsers slow down
    // the timers of hidden tabs) hands over all the bins that ended since the last one
    const subscribeTime = performance.now()
    let handedOver = 0
    return interval(updatePeriod).pipe(
        map(() => {
            const first = handedOver
            handedOver = Math.floor((performance.now() - subscribeTime) / binSize)
            return {first, count: handedOver - first}
        }),
        filter(({count}) => count > 0),
        map(({first, count}) => {
            const rows = binsFor(names.length, startTime + first * binSize, binSize, count)
            const maxTime = startTime + (first + count) * binSize
            return {
                seriesNames: new Set(names),
                maxTime,
                maxTimes: new Map(names.map(name => [name, maxTime])),
                newPoints: new Map(names.map((name, row) => [name, rows[row]]))
            }
        })
    )
}
