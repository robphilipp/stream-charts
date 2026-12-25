import {
    ordinal2DChartDataOf,
    ordinalDatumOf,
    seriesFrom,
    type Ordinal2DChartData,
    type OrdinalDatum,
    type OrdinalSeries,
} from "stream-charts";
import {interval, Observable} from "rxjs";
import {map} from "rxjs/operators";
import {randomNormal} from "d3";

/*
    for the StreamingHeatmapOrdinal2DChart

    Waves that move smoothly over a surface of rows and columns: the two-dimensional cousin of the
    dancing bars (see randomOrdinalData.ts). There's a sensor for each row and column, which reads the height of
    the waves at regular times. It's up to the plot to turn the readings into cells. As real ones do, a sensor
    loses its connection now and then, and then there are no readings from it for a while.
 */

/** The number of categories on the x-axis (columns) and on the y-axis (rows) */
export const NUM_COLUMNS = 75
export const NUM_ROWS = 50

const namesFor = (prefix: string, count: number): Array<string> =>
    Array.from({length: count}, (_, index) => `${prefix} ${index + 1}`)

export const COLUMNS: Array<string> = namesFor('col', NUM_COLUMNS)
export const ROWS: Array<string> = namesFor('row', NUM_ROWS)

// the periods (ms) of the ripples, of the diagonal wave, of the two waves' slow rise and fall, and of the
// ripples' center on its way around the surface (they don't divide each other, so the pattern takes a
// long time to repeat)
const RIPPLE_MS = 2300
const DIAGONAL_MS = 3700
const SWELL_MS = 9100
const CENTER_MS = 17_000

/**
 * The height of the waves: ripples that spread from a wandering center, and a wave that crosses the
 * surface diagonally, which take turns being the higher of the two
 * @param x The place along the x-axis, from 0 to 1
 * @param y The place along the y-axis, from 0 to 1
 * @param time The time (ms)
 * @return The height, from -1 to 1
 */
export function waveAt(x: number, y: number, time: number): number {
    const turn = (period: number): number => 2 * Math.PI * time / period

    const centerX = 0.5 + 0.3 * Math.cos(turn(CENTER_MS))
    const centerY = 0.5 + 0.3 * Math.sin(turn(CENTER_MS))
    // (the surface is wider than it's high, so this keeps the ripples round)
    const distance = Math.hypot((x - centerX) * NUM_COLUMNS / NUM_ROWS, y - centerY)
    const ripples = Math.cos(2 * Math.PI * 2.5 * distance - turn(RIPPLE_MS)) * Math.exp(-1.2 * distance)

    const diagonal = Math.sin(2 * Math.PI * (1.5 * x + y) - turn(DIAGONAL_MS))

    const share = 0.5 + 0.25 * Math.sin(turn(SWELL_MS))
    return share * ripples + (1 - share) * diagonal
}

/** The length of the heatmap's time bin, to start with (ms) */
export const DEFAULT_TIME_BIN_SIZE = 50

/** The time between two readings of a sensor (ms) */
export const READING_MS = 20

// the standard deviation of the sensors' errors
const ERROR = 0.03
const errorOf = randomNormal(0, ERROR)

// a sensor's connection is up or down for this long (ms) at a time, and this is the share of the time it's down
const CONNECTION_MS = 600
const DOWN_SHARE = 0.015

// the most time (ms) for which an update holds readings, so that an update that's very late (e.g. because the
// browser slows down the timers of hidden tabs) doesn't hold a huge number of them
const MAX_UPDATE_MS = 1000

/**
 * A number that looks random, but is always the same for the same two numbers
 * @return The number, from 0 to 1
 */
export function scrambled(a: number, b: number): number {
    const n = Math.sin(a * 127.1 + b * 311.7) * 43_758.5453
    return n - Math.floor(n)
}

/**
 * Whether a sensor is connected
 * @param sensor The number of the sensor
 * @param time The time (ms)
 * @param period How long (ms) a connection is up or down at a time
 * @param downShare The share of the time that it's down, from 0 to 1
 * @return `true` when it's connected
 */
export function isConnected(sensor: number, time: number, period: number, downShare: number): boolean {
    // (the sensors' periods don't start at the same time)
    return scrambled(sensor, Math.floor(time / period + scrambled(sensor, 0.5))) >= downShare
}

/**
 * The times of a sensor's readings: one for each interval, at a moment that differs from sensor to sensor
 * @param sensor The number of the sensor
 * @param interval The time between two readings (ms)
 * @param start The start of a stretch of time (exclusive)
 * @param end The end of the stretch (inclusive)
 * @return The times
 */
export function readingTimes(sensor: number, interval: number, start: number, end: number): Array<number> {
    const offset = scrambled(sensor, 0.25)
    const times: Array<number> = []
    for (let i = Math.floor(start / interval - offset) + 1; (i + offset) * interval <= end; i++) {
        times.push((i + offset) * interval)
    }
    return times
}

/**
 * The sensors' readings in a stretch of time
 * @param rows The rows' names (the y-categories)
 * @param columns The columns' names (the x-categories)
 * @param start The start of the stretch (ms, exclusive)
 * @param end The end of the stretch (ms, inclusive)
 * @return The readings for each row, in time order
 */
export function heightsBetween(
    rows: Array<string>,
    columns: Array<string>,
    start: number,
    end: number
): Map<string, Array<OrdinalDatum>> {
    const from = Math.max(start, end - MAX_UPDATE_MS)
    // (from the center of the first cell to that of the last)
    const placeOf = (index: number, count: number): number => (index + 0.5) / count
    return new Map(rows.map((row, r) => [
        row,
        columns
            .flatMap((column, c) => {
                const sensor = r * columns.length + c
                return readingTimes(sensor, READING_MS, from, end)
                    .filter(time => isConnected(sensor, time, CONNECTION_MS, DOWN_SHARE))
                    .map(time => ordinalDatumOf(
                        time, column, waveAt(placeOf(c, columns.length), placeOf(r, rows.length), time) + errorOf()
                    ))
            })
            .sort((a, b) => a.time - b.time)
    ]))
}

/**
 * Creates the initial (static) readings: the ones from just before time 0
 * @param rows The rows' names (the y-categories)
 * @param columns The columns' names (the x-categories)
 * @param [duration=DEFAULT_TIME_BIN_SIZE] The stretch of time (ms) that the readings are from
 * @return One series for each row
 */
export function initialWaveData(rows: Array<string>, columns: Array<string>, duration: number = DEFAULT_TIME_BIN_SIZE): Array<OrdinalSeries> {
    return Array.from(heightsBetween(rows, columns, -duration, 0))
        .map(([row, data]) => seriesFrom<OrdinalDatum>(row, data))
}

/**
 * Creates an observable of the sensors' readings, which carries on from the latest of the series' data. Each
 * update holds the readings since the one before it.
 * @param series The current series, one for each row
 * @param columns The columns' names (the x-categories)
 * @param updatePeriod The time between updates (ms)
 * @return An observable of the readings
 */
export function waveDataObservable(
    series: Array<OrdinalSeries>,
    columns: Array<string>,
    updatePeriod: number
): Observable<Ordinal2DChartData> {
    const rows = series.map(({name}) => name)
    const latest = series.reduce(
        (time, one) => Math.max(time, one.last().map(datum => datum.time).getOrElse(time)),
        -Infinity
    )
    const startTime = Number.isFinite(latest) ? latest : 0
    // the waves' time follows the wall clock, rather than a count of the ticks, so that they keep their
    // speed when ticks are late (e.g. browsers slow down the timers of hidden tabs)
    const subscribeTime = performance.now()
    let readUntil = startTime
    return interval(updatePeriod).pipe(
        map(() => {
            const from = readUntil
            readUntil = startTime + performance.now() - subscribeTime
            return ordinal2DChartDataOf(heightsBetween(rows, columns, from, readUntil))
        })
    )
}
