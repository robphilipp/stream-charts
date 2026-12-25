import type {Ordinal2DChartData} from "../observables/ordinals2d";
import {copyOrdinalDatum, type OrdinalDatum, type OrdinalSeries} from "../series/ordinalSeries";
import {BaseStreamingDataSource, type DataGenerator} from "./StreamingDataSource";

// a datum the source owns, and so may update
type Cell = {-readonly [K in keyof OrdinalDatum]: OrdinalDatum[K]}

export interface Ordinal2DDataSourceOptions {
    /**
     * The initial series, one for each y-category, owned (and mutated in place) by the source from here
     * on. When a series has several data for an x-category, the last one is the cell's value.
     */
    initialData: Array<OrdinalSeries>
    /**
     * Creates the observable of chart data each time the source starts
     */
    generator: DataGenerator<Ordinal2DChartData, OrdinalSeries>
    /**
     * Called with each series' new data as it arrives
     */
    onUpdateData?: (seriesName: string, data: Array<OrdinalDatum>) => void
}

/**
 * A data source for charts whose x- and y-axes are both categories (see {@link HeatmapPlotOrdinal2D}).
 * Each series is a y-category, and holds one datum for each x-category: its latest value. Because a
 * new value replaces the cell's previous one, the data doesn't grow as it streams, and there's no
 * old data to drop.
 */
export class Ordinal2DDataSource extends BaseStreamingDataSource<Ordinal2DChartData, OrdinalDatum, OrdinalSeries> {
    // map(y_category -> map(x_category -> datum)), holding the same data as the series do, for finding
    // the datum to update
    private readonly cells: Map<string, Map<string, Cell>>
    private readonly onUpdateData: ((seriesName: string, data: Array<OrdinalDatum>) => void) | undefined
    private currentTime: number = -Infinity

    /**
     * Creates the data source (stopped: call {@link start} to start it)
     * @param options The initial data and the generator
     */
    constructor(options: Ordinal2DDataSourceOptions) {
        super(options.initialData, options.generator)
        this.onUpdateData = options.onUpdateData
        this.cells = new Map(options.initialData.map(series => {
            // (leaves one datum for each x-category in the series)
            const initial = Array.from(series.data)
            while (series.data.length > 0) series.data.shift()
            const row = new Map<string, Cell>()
            initial.forEach(datum => this.update(series, row, datum))
            return [series.name, row]
        }))
    }

    /**
     * @return The latest time of any value the source has been given, or `-Infinity` when there is no data
     */
    latestTime(): number {
        return this.currentTime
    }

    /**
     * Replaces the value of each cell that has a new one. New values for a series that isn't in the
     * source are ignored (as in the other data sources). Calls `onUpdateData` with each series' new values.
     * @param data The chunk of chart data emitted by the generator
     */
    protected ingest(data: Ordinal2DChartData): void {
        data.newPoints.forEach((newData, name) => {
            if (this.onUpdateData) this.onUpdateData(name, newData)
            const series = this.seriesMap.get(name)
            const row = this.cells.get(name)
            if (series === undefined || row === undefined) return
            newData.forEach(datum => this.update(series, row, datum))
        })
    }

    /**
     * Sets a cell's value
     * @param series The cell's series
     * @param row The series' data, by x-category
     * @param datum The new value (copied, so that the source never changes the generator's data)
     */
    private update(series: OrdinalSeries, row: Map<string, Cell>, datum: OrdinalDatum): void {
        if (datum.time > this.currentTime) this.currentTime = datum.time
        const cell = row.get(datum.ordinal)
        if (cell === undefined) {
            const added: Cell = copyOrdinalDatum(datum)
            row.set(datum.ordinal, added)
            series.data.push(added)
        } else {
            // (updated in place: writing to the series' array goes through a proxy, which is slow
            // for thousands of cells at each update)
            cell.time = datum.time
            cell.value = datum.value
        }
    }
}
