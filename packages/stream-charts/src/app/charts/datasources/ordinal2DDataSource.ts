import type {Ordinal2DChartData} from "../observables/ordinals2d";
import type {OrdinalDatum} from "../series/ordinalSeries";
import {PointDataSource, type PointDataSourceOptions} from "./PointDataSource";

/**
 * The options for creating a {@link Ordinal2DDataSource}
 */
export type Ordinal2DDataSourceOptions = PointDataSourceOptions<Ordinal2DChartData, OrdinalDatum>

/**
 * A data source for charts whose x- and y-axes are both categories (see {@link HeatmapPlotOrdinal2D}).
 * Each series is a y-category, and holds points, each with its x-category, time, and value. The plot puts
 * them into cells.
 *
 * The plot only uses the points of its latest `timeBinSize`, so set `dropDataAfter` to that, or to something
 * longer. Without it, the source keeps all the points.
 */
export class Ordinal2DDataSource extends PointDataSource<Ordinal2DChartData, OrdinalDatum> {}
