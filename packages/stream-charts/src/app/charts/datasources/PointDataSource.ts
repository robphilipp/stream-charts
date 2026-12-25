import type {ChartData} from "../observables/ChartData";
import type {BaseSeries} from "../series/baseSeries";
import {BaseStreamingDataSource, type DataGenerator} from "./StreamingDataSource";

/**
 * Chart data that holds new points, by the name of their series, and the latest time
 */
interface PointChartData<D> extends ChartData {
    maxTime: number
    newPoints: Map<string, Array<D>>
}

/**
 * The options for creating an {@link Ordinal2DDataSource} or a {@link Continuous2DDataSource}
 */
export interface PointDataSourceOptions<CD extends ChartData, D> {
    /**
     * The initial series, owned (and mutated in place) by the source from here on
     */
    initialData: Array<BaseSeries<D>>
    /**
     * Creates the observable of chart data each time the source starts
     */
    generator: DataGenerator<CD, BaseSeries<D>>
    /**
     * Points older than this (ms), relative to the latest point of any series, are dropped as new points
     * arrive. Defaults to `Infinity` (never drop).
     */
    dropDataAfter?: number
    /**
     * Called with each series' new points as they arrive
     */
    onUpdateData?: (seriesName: string, data: Array<D>) => void
}

/**
 * The base of the data sources that hold points for a while, which the plot puts into cells (see
 * {@link Ordinal2DDataSource} and {@link Continuous2DDataSource}). The points of a series are in time order,
 * and those whose time isn't a finite number are left out.
 * @template CD The type of the chart data
 * @template D The type of the points
 */
export abstract class PointDataSource<CD extends PointChartData<D>, D extends {readonly time: number}>
    extends BaseStreamingDataSource<CD, D, BaseSeries<D>> {

    private dropDataAfter: number
    private readonly onUpdateData: ((seriesName: string, data: Array<D>) => void) | undefined
    private currentTime: number

    /**
     * Creates the data source (stopped: call {@link start} to start it)
     * @param options The initial data, the generator, and how long to keep the points
     */
    constructor(options: PointDataSourceOptions<CD, D>) {
        super(options.initialData, options.generator)
        this.dropDataAfter = options.dropDataAfter ?? Infinity
        this.onUpdateData = options.onUpdateData
        options.initialData.forEach(({data}) => {
            for (let i = data.length - 1; i >= 0; i--) if (!Number.isFinite(data[i].time)) data.splice(i, 1)
        })
        this.currentTime = options.initialData.reduce(
            (latest, series) => Math.max(latest, series.last().map(({time}) => time).getOrElse(latest)),
            -Infinity
        )
    }

    /**
     * Changes how long the points are kept; takes effect as the next points arrive
     * @param dropDataAfter Points older than this (ms) are dropped
     */
    setDropDataAfter(dropDataAfter: number): void {
        this.dropDataAfter = dropDataAfter
    }

    /**
     * @return The latest time of any point the source has been given, or `-Infinity` when there are none
     */
    latestTime(): number {
        return this.currentTime
    }

    /**
     * Adds the new points to their series, and drops the old points of *every* series, so that those of a
     * series that has gone quiet don't linger. New points for a series that isn't in the source are
     * ignored (as in the other data sources), and so are points whose time isn't a finite number, which have no
     * place in the order of time. Calls `onUpdateData` with each series' new points.
     * @param data The chunk of chart data emitted by the generator
     */
    protected ingest(data: CD): void {
        this.currentTime = Math.max(this.currentTime, data.maxTime)
        data.newPoints.forEach((newData, name) => {
            if (this.onUpdateData) this.onUpdateData(name, newData)
            const series = this.seriesMap.get(name)
            // (one at a time: spreading a very large chunk into one call would overflow the stack)
            if (series !== undefined) newData.forEach(datum => {
                if (Number.isFinite(datum.time)) series.data.push(datum)
            })
        })
        this.seriesMap.forEach(({data: points}) => {
            while (points.length > 0 && this.currentTime - points[0].time > this.dropDataAfter) points.shift()
        })
    }
}
