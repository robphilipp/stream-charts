import type {ChartData} from "./ChartData";
import type {Continuous2DDatum} from "../series/continuous2DSeries";

/**
 * Chart data for charts of points on a surface with two numeric axes (see {@link HeatmapPlotContinuous2D})
 */
export interface Continuous2DChartData extends ChartData {
    /**
     * The latest time of the new points (`-Infinity` when there are none)
     */
    maxTime: number
    /**
     * The new points, by the name of their series, each series' points ordered by time
     */
    newPoints: Map<string, Array<Continuous2DDatum>>
}

/**
 * Creates the chart data for a chunk of new points
 * @param newPoints The new points, by the name of their series
 * @return The chart data
 */
export function continuous2DChartDataOf(newPoints: Map<string, Array<Continuous2DDatum>>): Continuous2DChartData {
    let maxTime = -Infinity
    newPoints.forEach(points => points.forEach(({time}) => {
        if (time > maxTime) maxTime = time
    }))
    return {seriesNames: new Set(newPoints.keys()), maxTime, newPoints}
}
