import type {Continuous2DChartData} from "../observables/continuous2d";
import type {Continuous2DDatum} from "../series/continuous2DSeries";
import {PointDataSource, type PointDataSourceOptions} from "./PointDataSource";

/**
 * The options for creating a {@link Continuous2DDataSource}
 */
export type Continuous2DDataSourceOptions = PointDataSourceOptions<Continuous2DChartData, Continuous2DDatum>

/**
 * A data source for charts of points on a surface with two numeric axes (see
 * {@link HeatmapPlotContinuous2D}). It holds the points themselves, and the plot puts them into cells.
 *
 * The plot only uses the points of its latest `timeBinSize`, so set `dropDataAfter` to that, or to something
 * longer. Without it, the source keeps all the points.
 */
export class Continuous2DDataSource extends PointDataSource<Continuous2DChartData, Continuous2DDatum> {}
