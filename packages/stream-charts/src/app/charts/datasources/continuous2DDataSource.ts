import type {Continuous2DChartData} from "../observables/continuous2d";
import type {Continuous2DDatum, Continuous2DSeries} from "../series/continuous2DSeries";
import {BaseStreamingDataSource, type DataGenerator} from "./StreamingDataSource";

export interface Continuous2DDataSourceOptions {
    /**
     * The initial series, owned (and mutated in place) by the source from here on
     */
    initialData: Array<Continuous2DSeries>
    /**
     * Creates the observable of chart data each time the source starts
     */
    generator: DataGenerator<Continuous2DChartData, Continuous2DSeries>
    /**
     * Points older than this (ms), relative to the latest point of any series, are dropped as new points
     * arrive. Defaults to `Infinity` (never drop).
     */
    dropDataAfter?: number
    /**
     * Called with each series' new points as they arrive
     */
    onUpdateData?: (seriesName: string, data: Array<Continuous2DDatum>) => void
}

/**
 * A data source for charts of points on a surface with two numeric axes (see
 * {@link HeatmapPlotContinuous2D}). It holds the points themselves, and the plot puts them into cells.
 * So `dropDataAfter` sets the stretch of time that each cell's value is for.
 */
export class Continuous2DDataSource extends BaseStreamingDataSource<Continuous2DChartData, Continuous2DDatum, Continuous2DSeries> {
    private dropDataAfter: number
    private readonly onUpdateData: ((seriesName: string, data: Array<Continuous2DDatum>) => void) | undefined
    private currentTime: number

    /**
     * Creates the data source (stopped: call {@link start} to start it)
     * @param options The initial data, the generator, and how long to keep the points
     */
    constructor(options: Continuous2DDataSourceOptions) {
        super(options.initialData, options.generator)
        this.dropDataAfter = options.dropDataAfter ?? Infinity
        this.onUpdateData = options.onUpdateData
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
     * ignored (as in the other data sources). Calls `onUpdateData` with each series' new points.
     * @param data The chunk of chart data emitted by the generator
     */
    protected ingest(data: Continuous2DChartData): void {
        this.currentTime = Math.max(this.currentTime, data.maxTime)
        data.newPoints.forEach((newData, name) => {
            if (this.onUpdateData) this.onUpdateData(name, newData)
            const series = this.seriesMap.get(name)
            // (one at a time: spreading a very large chunk into one call would overflow the stack)
            if (series !== undefined) newData.forEach(datum => series.data.push(datum))
        })
        this.seriesMap.forEach(({data: points}) => {
            while (points.length > 0 && this.currentTime - points[0].time > this.dropDataAfter) points.shift()
        })
    }
}
