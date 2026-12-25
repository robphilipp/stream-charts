import {
    continuous2DChartDataOf,
    continuous2DDatumOf,
    seriesFrom,
    type Continuous2DChartData,
    type Continuous2DDatum,
    type Continuous2DSeries,
} from "stream-charts";
import {interval, Observable} from "rxjs";
import {map} from "rxjs/operators";
import {randomNormal} from "d3";
import {waveAt} from "./waveData.ts";

/*
    for the StreamingHeatmapContinuous2DChart

    Sensors that measure the height of waves at random places on a surface, at random times. They're the same
    waves as in the 2D heatmap example (see waveData.ts), but here nobody has put them on a grid: that's for
    the plot to do. The sensors have a preference for high places, so there are more points on the crests than
    in the troughs, and they're not very precise.
 */

/** The surface: the domains of the x- and y-axis (m) */
export const X_DOMAIN: [number, number] = [0, 15]
export const Y_DOMAIN: [number, number] = [0, 10]

const NUM_SENSORS = 10
export const SENSORS: Array<string> = Array.from({length: NUM_SENSORS}, (_, i) => `sensor ${i + 1}`)

/** The length of the heatmap's time bin, to start with (ms) */
export const DEFAULT_TIME_BIN_SIZE = 750

// the number of places the sensors consider each second (they skip some of the low ones)
const PLACES_PER_SECOND = 50_000
// the chance that a sensor measures at the lowest place there can be (it's 1 for the highest)
const LEAST_CHANCE = 0.3
// the standard deviation of the sensors' measurement errors
const ERROR = 0.1
// the most time (ms) for which an update holds points, so that an update that's very late (e.g. because the
// browser slows down the timers of hidden tabs) doesn't hold a huge number of them
const MAX_UPDATE_MS = 1000

const errorOf = randomNormal(0, ERROR)

/**
 * The points measured in a stretch of time, spread evenly over it
 * @param sensors The names of the sensors
 * @param start The start of the stretch (ms)
 * @param end The end of the stretch (ms)
 * @return The points, by sensor, each sensor's points in time order
 */
export function pointsBetween(sensors: Array<string>, start: number, end: number): Map<string, Array<Continuous2DDatum>> {
    const points = new Map<string, Array<Continuous2DDatum>>(sensors.map(name => [name, []]))
    const from = Math.max(start, end - MAX_UPDATE_MS)
    const places = Math.round((end - from) * PLACES_PER_SECOND / 1000)
    for (let i = 0; i < places; i++) {
        const time = from + (i + 1) * (end - from) / places
        const [u, v] = [Math.random(), Math.random()]
        // (row 1 of the 2D heatmap is at the top, whereas y starts at the bottom)
        const height = waveAt(u, 1 - v, time)
        if (Math.random() > LEAST_CHANCE + (1 - LEAST_CHANCE) * (1 + height) / 2) continue
        points.get(sensors[i % sensors.length])?.push(continuous2DDatumOf(
            X_DOMAIN[0] + u * (X_DOMAIN[1] - X_DOMAIN[0]),
            Y_DOMAIN[0] + v * (Y_DOMAIN[1] - Y_DOMAIN[0]),
            time,
            height + errorOf()
        ))
    }
    return points
}

/**
 * Creates the initial (static) points: the ones measured just before time 0
 * @param sensors The names of the sensors
 * @param [duration=DEFAULT_TIME_BIN_SIZE] The stretch of time (ms) that the points are from
 * @return One series for each sensor
 */
export function initialPointData(sensors: Array<string>, duration: number = DEFAULT_TIME_BIN_SIZE): Array<Continuous2DSeries> {
    return Array.from(pointsBetween(sensors, -duration, 0))
        .map(([name, points]) => seriesFrom<Continuous2DDatum>(name, points))
}

/**
 * Creates an observable of the sensors' points, which carries on from the latest of the series' points. Each
 * update holds the points measured since the one before it.
 * @param series The current series, one for each sensor
 * @param updatePeriod The time between updates (ms)
 * @return An observable of the points
 */
export function pointDataObservable(series: Array<Continuous2DSeries>, updatePeriod: number): Observable<Continuous2DChartData> {
    const sensors = series.map(({name}) => name)
    const latest = series.reduce(
        (time, one) => Math.max(time, one.last().map(point => point.time).getOrElse(time)),
        -Infinity
    )
    const startTime = Number.isFinite(latest) ? latest : 0
    // (the points' time follows the wall clock, for the reason explained in waveDataObservable)
    const subscribeTime = performance.now()
    let measuredUntil = startTime
    return interval(updatePeriod).pipe(
        map(() => {
            const from = measuredUntil
            measuredUntil = startTime + performance.now() - subscribeTime
            return continuous2DChartDataOf(pointsBetween(sensors, from, measuredUntil))
        })
    )
}
