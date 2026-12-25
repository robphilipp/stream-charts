import type {ChartData} from "./ChartData";
import type {OrdinalDatum} from "../series/ordinalSeries";

/**
 * Chart data for charts whose x- and y-axes are both categories (see {@link HeatmapPlotOrdinal2D}).
 * Each series is a y-category, and each of its data holds the value for one x-category (the datum's
 * `ordinal`).
 */
export interface Ordinal2DChartData extends ChartData {
    /**
     * The latest time of the new points (`-Infinity` when there are none)
     */
    maxTime: number
    /**
     * The new values, by the name of the series (`map(y_category -> array(datum))`). Only the cells
     * that changed need to be here.
     */
    newPoints: Map<string, Array<OrdinalDatum>>
}

/**
 * Creates the chart data for a chunk of new values
 * @param newPoints The new values, by the name of the series (the y-category)
 * @return The chart data
 */
export function ordinal2DChartDataOf(newPoints: Map<string, Array<OrdinalDatum>>): Ordinal2DChartData {
    let maxTime = -Infinity
    newPoints.forEach(points => points.forEach(({time}) => {
        if (time > maxTime) maxTime = time
    }))
    return {seriesNames: new Set(newPoints.keys()), maxTime, newPoints}
}
