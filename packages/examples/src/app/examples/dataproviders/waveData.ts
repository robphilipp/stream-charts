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

/*
    for the StreamingHeatmapOrdinal2DChart

    Waves that move smoothly over a surface of rows and columns: the two-dimensional cousin of the
    dancing bars (see randomOrdinalData.ts).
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

/**
 * The waves' heights at a time, for each row
 * @param rows The rows' names (the y-categories)
 * @param columns The columns' names (the x-categories)
 * @param time The time (ms)
 * @return For each row, a datum for each column
 */
function wavesAt(rows: Array<string>, columns: Array<string>, time: number): Map<string, Array<OrdinalDatum>> {
    // (from the center of the first cell to that of the last)
    const placeOf = (index: number, count: number): number => (index + 0.5) / count
    return new Map(rows.map((row, r) => [
        row,
        columns.map((column, c) =>
            ordinalDatumOf(time, column, waveAt(placeOf(c, columns.length), placeOf(r, rows.length), time))
        )
    ]))
}

/**
 * Creates the initial (static) waves, at time 0
 * @param rows The rows' names (the y-categories)
 * @param columns The columns' names (the x-categories)
 * @return One series for each row
 */
export function initialWaveData(rows: Array<string>, columns: Array<string>): Array<OrdinalSeries> {
    return Array.from(wavesAt(rows, columns, 0)).map(([row, data]) => seriesFrom<OrdinalDatum>(row, data))
}

/**
 * Creates an observable of the waves, which carries on from the latest of the series' data. Each update
 * holds a new value for every cell.
 * @param series The current series, one for each row
 * @param columns The columns' names (the x-categories)
 * @param updatePeriod The time between updates (ms)
 * @return An observable of the waves
 */
export function waveDataObservable(
    series: Array<OrdinalSeries>,
    columns: Array<string>,
    updatePeriod: number
): Observable<Ordinal2DChartData> {
    const rows = series.map(({name}) => name)
    const startTime = series.reduce(
        (latest, {data}) => data.reduce((time, datum) => Math.max(time, datum.time), latest),
        0
    )
    // the waves' time follows the wall clock, rather than a count of the ticks, so that they keep their
    // speed when ticks are late (e.g. browsers slow down the timers of hidden tabs)
    const subscribeTime = performance.now()
    return interval(updatePeriod).pipe(
        map(() => ordinal2DChartDataOf(wavesAt(rows, columns, startTime + performance.now() - subscribeTime)))
    )
}
