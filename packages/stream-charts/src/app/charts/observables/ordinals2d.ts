import type {ChartData} from "./ChartData";
import type {OrdinalDatum} from "../series/ordinalSeries";

/**
 * Chart data for charts whose x- and y-axes are both categories (see {@link HeatmapPlotOrdinal2D}).
 * Each series is a y-category, and each of its points has an x-category (the datum's `ordinal`), a time,
 * and a value.
 */
export interface Ordinal2DChartData extends ChartData {
    /**
     * The latest time of the new points (`-Infinity` when there are none)
     */
    maxTime: number
    /**
     * The new points, by the name of the series (`map(y_category -> array(datum))`), each series' points in
     * time order. A cell can have any number of them, or none.
     */
    newPoints: Map<string, Array<OrdinalDatum>>
}

/**
 * Creates the chart data for a chunk of new points
 * @param newPoints The new points, by the name of the series (the y-category)
 * @return The chart data
 */
export function ordinal2DChartDataOf(newPoints: Map<string, Array<OrdinalDatum>>): Ordinal2DChartData {
    let maxTime = -Infinity
    newPoints.forEach(points => points.forEach(({time}) => {
        if (time > maxTime) maxTime = time
    }))
    return {seriesNames: new Set(newPoints.keys()), maxTime, newPoints}
}
