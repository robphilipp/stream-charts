import {
    initialTimeSeriesChartData,
    seriesFrom,
    type Datum,
    type TimeSeries,
    type TimeSeriesChartData,
} from "stream-charts";
import {interval, Observable} from "rxjs";
import {filter, map} from "rxjs/operators";
import {randomPoisson} from "d3";

/*
    Simulated place cells of a rat's hippocampus, while it runs back and forth on a track.

    A place cell fires when the rat is at (or near) the cell's own place on the track. The rows are in
    the order of their places, so running shows up as a diagonal stripe. There are two finer patterns:
    - while running, the cells fire in time with the theta rhythm (8 cycles a second), and in each cycle
      the activity sweeps from the places just behind the rat to those just ahead of it ("theta sequences")
    - while resting at an end of the track, the cells replay the run the rat just made, backwards, and many
      times faster ("replays")

    The patterns are real, but simplified, and the numbers are only roughly those of a rat.
 */

/** The default length of the time bins in which the spikes are counted (ms) */
export const DEFAULT_BIN_SIZE = 25

/** The value for the top of the colors (Hz): about the highest rate there is */
export const TOP_RATE = 50

// the rat runs along the track, rests at the end, runs back, and rests again (ms)
const RUN_MS = 3000
const REST_MS = 1000
const LAP_MS = 2 * (RUN_MS + REST_MS)

// the theta rhythm's period (ms), and how much of the track the activity sweeps over in each
const THETA_MS = 125
const THETA_SWEEP = 0.25

// the times into the rest at which the replays start, and how long they last (ms)
const REPLAY_STARTS = [250, 650]
const REPLAY_MS = 200

// the rates (Hz) at the center of the activity, and of the background
const RUN_RATE = 22
const REPLAY_RATE = 45
const BACKGROUND_RATE = 1

// the width of a cell's place (the standard deviation, as a fraction of the track)
const PLACE_WIDTH = 0.05

// each row counts the spikes of this many cells that share a place
const CELLS_PER_ROW = 50

// the time steps (ms) at which the activity is sampled within a bin
const SAMPLE_MS = 5

/**
 * The place the cells' activity is centered on, and the rate there
 */
type Activity = {
    // from 0 (one end of the track) to 1 (the other end)
    place: number
    rate: number
}

/**
 * The cells' activity at a time
 * @param time The time (ms)
 * @return The place the activity is centered on, and the rate there
 */
export function activityAt(time: number): Activity {
    const lapTime = time % LAP_MS
    const outbound = lapTime < LAP_MS / 2
    const runTime = lapTime % (LAP_MS / 2)
    // (the way back is the mirror image of the way there)
    const onTrack = (place: number): number => outbound ? place : 1 - place

    if (runTime < RUN_MS) {
        const phase = (runTime % THETA_MS) / THETA_MS
        return {
            place: onTrack(runTime / RUN_MS + THETA_SWEEP * (phase - 0.5)),
            rate: RUN_RATE * (1 - Math.cos(2 * Math.PI * phase))
        }
    }
    const replayTime = REPLAY_STARTS
        .map(start => runTime - RUN_MS - start)
        .find(elapsed => elapsed >= 0 && elapsed < REPLAY_MS)
    return replayTime === undefined ?
        {place: 0, rate: 0} :
        {place: onTrack(1 - replayTime / REPLAY_MS), rate: REPLAY_RATE}
}

/**
 * The rows' mean firing rates over a time bin, without the randomness of the spikes
 * @param numRows The number of rows, whose places are spread evenly over the track
 * @param start The start of the bin (ms)
 * @param end The end of the bin (ms)
 * @return The rate (Hz) of each row
 */
export function expectedRates(numRows: number, start: number, end: number): Array<number> {
    const samples = Math.max(1, Math.round((end - start) / SAMPLE_MS))
    const rates = new Array<number>(numRows).fill(BACKGROUND_RATE)
    for (let i = 0; i < samples; i++) {
        const {place, rate} = activityAt(start + (i + 0.5) * (end - start) / samples)
        if (rate === 0) continue
        for (let row = 0; row < numRows; row++) {
            const distance = (row + 0.5) / numRows - place
            rates[row] += rate * Math.exp(-0.5 * (distance / PLACE_WIDTH) ** 2) / samples
        }
    }
    return rates
}

/**
 * The rows' firing rates over a time bin, from counting the (random) spikes in it. So, as with real
 * recordings, the shorter the bin, the fewer the spikes, and the noisier the rate.
 * @param numRows The number of rows
 * @param start The start of the bin (ms)
 * @param end The end of the bin (ms)
 * @return The rate (Hz) of each row
 */
export function ratesFor(numRows: number, start: number, end: number): Array<number> {
    // the rate of one spike in the bin
    const ratePerSpike = 1000 / (CELLS_PER_ROW * (end - start))
    return expectedRates(numRows, start, end).map(rate => randomPoisson(rate / ratePerSpike)() * ratePerSpike)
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
