import type {Datum, TimeSeries} from "../series/timeSeries";
import type {TimeSeriesChartData} from "../series/timeSeriesChartData";
import {removeUntimed} from "../series/baseSeries";
import {BaseStreamingDataSource, type DataGenerator} from "./StreamingDataSource";

/**
 * Maps a series name to the "time group" whose clock governs it. Series in the same group share
 * one current time (the max time over all of them), which is what `dropDataAfter` is measured
 * against. Plots group series by their x-axis, so this is typically
 * `name => axisAssignments.get(name)?.xAxis ?? defaultXAxisId`.
 */
export type TimeGroupFor = (seriesName: string) => string

/**
 * The default time grouping: one group, holding all the series
 */
const SINGLE_TIME_GROUP: TimeGroupFor = () => ""

/**
 * Calculates the current time for each time group present in the chart data: the max over the
 * group's series of each series' own max time (falling back to the chart-wide max time). Shared
 * by the data source (for dropping old data) and the plots' view drivers (for advancing each
 * x-axis), so both agree on what "now" is for each axis.
 * @param data The chart data
 * @param timeGroupFor Maps each series to its time group
 * @return A map(group -> current_time), without the groups that have no (finite) time
 */
export function currentTimesByGroup(data: TimeSeriesChartData, timeGroupFor: TimeGroupFor): Map<string, number> {
    const times = new Map<string, number>()
    data.seriesNames.forEach(name => {
        const group = timeGroupFor(name)
        const seriesTime = data.maxTimes.get(name) || data.maxTime
        // (a point without a valid time can make these times invalid, too)
        if (Number.isFinite(seriesTime)) times.set(group, Math.max(times.get(group) ?? -Infinity, seriesTime))
    })
    return times
}

export interface TimeSeriesDataSourceOptions {
    /**
     * The initial series, owned (and mutated in place) by the source from here on
     */
    initialData: Array<TimeSeries>
    /**
     * Creates the observable of chart data each time the source starts
     */
    generator: DataGenerator<TimeSeriesChartData, TimeSeries>
    /**
     * Data older than this (ms), relative to its time group's current time, is dropped as new
     * data arrives, also from the series that have no new data. Defaults to `Infinity` (never drop).
     */
    dropDataAfter?: number
    /**
     * Assigns each series to a time group (see {@link TimeGroupFor}). Defaults to one group for
     * all series.
     */
    timeGroupFor?: TimeGroupFor
    /**
     * Called with each series' new data as it arrives
     */
    onUpdateData?: (seriesName: string, data: Array<Datum>) => void
}

/**
 * A data source for time-series charts (e.g. the scatter and raster plots, and the heatmap over time)
 */
export class TimeSeriesDataSource extends BaseStreamingDataSource<TimeSeriesChartData, Datum, TimeSeries> {
    private dropDataAfter: number
    private readonly timeGroupFor: TimeGroupFor
    private readonly onUpdateData: ((seriesName: string, data: Array<Datum>) => void) | undefined

    /**
     * Creates a time-series data source (stopped: call {@link start} to start it)
     * @param options The initial data, the generator, and the data-retention settings
     */
    constructor(options: TimeSeriesDataSourceOptions) {
        super(options.initialData, options.generator)
        options.initialData.forEach(series => removeUntimed(series, ({x}) => x))
        this.dropDataAfter = options.dropDataAfter ?? Infinity
        this.timeGroupFor = options.timeGroupFor ?? SINGLE_TIME_GROUP
        this.onUpdateData = options.onUpdateData
    }

    /**
     * Changes how long data is kept; takes effect as the next data arrives
     * @param dropDataAfter Data older than this (ms) is dropped
     */
    setDropDataAfter(dropDataAfter: number): void {
        this.dropDataAfter = dropDataAfter
    }

    /**
     * @return The latest time (the `x` of the last datum) over all the series, or
     * `-Infinity` when there is no data
     */
    latestTime(): number {
        return this.seriesList().reduce(
            (tMax, series) => Math.max(tMax, series.last().map(datum => datum.x).getOrElse(tMax)),
            -Infinity
        )
    }

    /**
     * Adds each series' new points to it, and drops the points of *every* series that are older than
     * `dropDataAfter` relative to the current time of the series' time group (see
     * `currentTimesByGroup`), so that those of a series that has gone quiet don't linger. (Nothing is
     * dropped from the series of a time group that isn't in the chunk, as its clock hasn't moved.) New
     * points for a series that isn't in the source are ignored (time-series charts have a fixed set of
     * series), and so are points whose time isn't a finite number. Calls `onUpdateData` with each
     * series' new points.
     * @param data The chunk of chart data emitted by the generator
     */
    protected ingest(data: TimeSeriesChartData): void {
        data.newPoints.forEach((newData, name) => {
            if (this.onUpdateData) this.onUpdateData(name, newData)
            const series = this.seriesMap.get(name)
            // (one at a time: spreading a very large chunk into one call would overflow the stack)
            if (series !== undefined) newData.forEach(datum => {
                if (Number.isFinite(datum.x)) series.data.push(datum)
            })
        })

        const groupTimes = currentTimesByGroup(data, this.timeGroupFor)
        this.seriesMap.forEach(({data: points}, name) => {
            const currentTime = groupTimes.get(this.timeGroupFor(name))
            if (currentTime === undefined) return
            // (a series that has fallen far behind its group can be left without any points)
            while (points.length > 0 && currentTime - points[0].x > this.dropDataAfter) points.shift()
        })
    }
}
