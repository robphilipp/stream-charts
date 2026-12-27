import {
    initialTimeSeriesChartData,
    seriesFrom,
    type Datum,
    type StreamClock,
    type TimeSeries,
    type TimeSeriesChartData,
} from "stream-charts";
import {interval, Observable} from "rxjs";
import {map} from "rxjs/operators";
import {randomNormal} from "d3";
import {isConnected, readingTimes, waveAt} from "./waveData.ts";

/*
    for the StreamingHeatmapChart

    Readings of the firing rates of simulated neurons, as waves of activity pass over them. They're the same
    waves as in the 2D heatmap example (see waveData.ts), which shows them moving over a whole surface.
    Here, we see them from one place on that surface: the neurons are the column down its middle, and the
    heatmap shows what happens to them over time.

    Each neuron has a probe that reads its rate at regular times. It's up to the plot to put the readings into time
    bins. As real ones do, a probe loses contact now and then, and then there are no readings from it for a while.
 */

/** The value for the top of the colors (Hz): the highest rate there can be */
export const TOP_RATE = 50

/** The time between two readings of a neuron's rate (ms) */
export const READING_MS = 10

// where the neurons' column is on the waves' surface (from 0, the left, to 1, the right)
const COLUMN = 0.5

// the standard deviation of the probes' errors (Hz)
const ERROR = 2
const errorOf = randomNormal(0, ERROR)

// a probe has contact, or not, for this long (ms) at a time, and this is the share of the time it doesn't
const CONTACT_MS = 700
const LOST_SHARE = 0.03

/**
 * A neuron's firing rate
 * @param row The neuron's row
 * @param numRows The number of rows, which are spread evenly from the top to the bottom of the surface
 * @param time The time (ms)
 * @return The rate (Hz), from 0 (at the waves' lowest) to {@link TOP_RATE} (at their highest)
 */
export const rateAt = (row: number, numRows: number, time: number): number =>
    // (the waves' heights are from -1 to 1)
    TOP_RATE * (1 + waveAt(COLUMN, (row + 0.5) / numRows, time)) / 2

/**
 * The readings of the neurons' rates in a stretch of time
 * @param numRows The number of neurons
 * @param start The start of the stretch (ms, exclusive)
 * @param end The end of the stretch (ms, inclusive)
 * @return For each neuron, its readings, in time order
 */
export function readingsBetween(numRows: number, start: number, end: number): Array<Array<Datum>> {
    return Array.from({length: numRows}, (_, row) =>
        readingTimes(row, READING_MS, start, end)
            .filter(time => isConnected(row, time, CONTACT_MS, LOST_SHARE))
            // (a rate can't be negative, whatever the error)
            .map(time => ({x: time, y: Math.max(0, rateAt(row, numRows, time) + errorOf())}))
    )
}

/**
 * Creates the initial (static) readings for the specified series, starting at time 0
 * @param seriesNames The names of the series (the rows, top to bottom)
 * @param duration The time the data spans (ms)
 * @return The initial readings, one series for each name
 */
export function initialRateData(seriesNames: Array<string>, duration: number): Array<TimeSeries> {
    const rows = readingsBetween(seriesNames.length, 0, duration)
    return seriesNames.map((name, row) => seriesFrom<Datum>(name, rows[row]))
}

/**
 * Creates an observable of the readings of the firing rates. Each update hands over the readings since the
 * previous one. It carries on from the latest of the series' data.
 * @param series The current series
 * @param updatePeriod The time between updates (ms)
 * @param [clock] The simulation's clock, by which the data's time passes (defaults to real time)
 * @return An observable of the readings
 */
export function rateDataObservable(
    series: Array<TimeSeries>,
    updatePeriod: number,
    clock: StreamClock = realTime => realTime
): Observable<TimeSeriesChartData> {
    const names = series.map(({name}) => name)
    const startTime = Math.max(0, initialTimeSeriesChartData(series).maxTime)
    // the readings follow from the elapsed time, rather than from a count of the ticks, for the
    // reason explained in randomSpikeDataObservable. A late tick (e.g. browsers slow down the timers of hidden
    // tabs) hands over all the readings since the last one
    const subscribeTime = clock(performance.now())
    let readUntil = startTime
    return interval(updatePeriod).pipe(
        map(() => {
            const from = readUntil
            readUntil = startTime + clock(performance.now()) - subscribeTime
            const rows = readingsBetween(names.length, from, readUntil)
            return {
                seriesNames: new Set(names),
                maxTime: readUntil,
                maxTimes: new Map(names.map(name => [name, readUntil])),
                newPoints: new Map(names.map((name, row) => [name, rows[row]]))
            }
        })
    )
}
