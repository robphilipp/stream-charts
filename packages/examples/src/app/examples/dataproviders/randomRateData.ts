import {
    initialTimeSeriesChartData,
    seriesFrom,
    type Datum,
    type TimeSeries,
    type TimeSeriesChartData,
} from "stream-charts";
import {interval, Observable} from "rxjs";
import {filter, map} from "rxjs/operators";

// the bump of activity: its highest rate (Hz), how long it takes to travel once around the rows
// (ms), and its width (as a fraction of the rows)
const BUMP_RATE = 40
const BUMP_PERIOD_MS = 4000
const BUMP_WIDTH = 0.05

// every neuron also fires at a random background rate, up to this (Hz)
const BACKGROUND_RATE = 3

/** The highest rate there can be (Hz) */
export const MAX_RATE = BUMP_RATE + BACKGROUND_RATE

/**
 * A neuron's firing rate: a bump of activity that travels around the rows (as if the last row were
 * next to the first), on top of a random background
 * @param row The index of the neuron's row
 * @param numRows The number of rows
 * @param time The time (ms)
 * @return The rate (Hz)
 */
export function rateFor(row: number, numRows: number, time: number): number {
    const center = (time / BUMP_PERIOD_MS * numRows) % numRows
    const distance = Math.min(Math.abs(row - center), numRows - Math.abs(row - center))
    const width = Math.max(1, BUMP_WIDTH * numRows)
    return BUMP_RATE * Math.exp(-0.5 * (distance / width) ** 2) + BACKGROUND_RATE * Math.random()
}

/**
 * Creates initial (static) rates for the specified series: one for each of `numBins` successive time
 * bins, the first of which starts at time 0
 * @param seriesNames The names of the series (the rows, top to bottom)
 * @param binPeriod The length of each time bin (ms)
 * @param numBins The number of time bins
 * @return The initial rates, one series for each name
 */
export function initialRateData(seriesNames: Array<string>, binPeriod: number, numBins: number): Array<TimeSeries> {
    return seriesNames.map((name, row) => seriesFrom<Datum>(
        name,
        Array.from({length: numBins}, (_, bin) => {
            // (a datum's time is the end of its bin)
            const time = (bin + 1) * binPeriod
            return {x: time, y: rateFor(row, seriesNames.length, time)}
        })
    ))
}

/**
 * Creates an observable of firing rates: one for each series and time bin, handed over as the bins
 * end. It carries on from the latest of the series' data.
 * @param series The current series
 * @param binPeriod The length of each time bin (ms), and so also the time between updates
 * @return An observable of the rates
 */
export function rateDataObservable(series: Array<TimeSeries>, binPeriod: number): Observable<TimeSeriesChartData> {
    const names = series.map(({name}) => name)
    const startTime = Math.max(0, initialTimeSeriesChartData(series).maxTime)
    // the bins that have ended follow from the elapsed wall-clock time, rather than from a count of the
    // ticks, for the reason explained in randomSpikeDataObservable. A late tick (e.g. browsers slow down
    // the timers of hidden tabs) hands over all the bins that ended since the last one
    const subscribeTime = performance.now()
    let handedOver = 0
    return interval(binPeriod).pipe(
        map(() => {
            const ended = Math.floor((performance.now() - subscribeTime) / binPeriod)
            const times = Array.from(
                {length: ended - handedOver},
                (_, bin) => startTime + (handedOver + bin + 1) * binPeriod
            )
            handedOver = ended
            return times
        }),
        filter(times => times.length > 0),
        map(times => {
            const maxTime = times[times.length - 1]
            return {
                seriesNames: new Set(names),
                maxTime,
                maxTimes: new Map(names.map(name => [name, maxTime])),
                newPoints: new Map(names.map((name, row) => [
                    name,
                    times.map(time => ({x: time, y: rateFor(row, names.length, time)}))
                ]))
            }
        })
    )
}
