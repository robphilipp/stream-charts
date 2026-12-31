/*
    The public API of the stream-charts library. Everything an application needs is exported from
    here; anything not exported here is internal, and may change without notice.
 */

/*
 | THE CHART
 */
export {Chart, type Props as ChartProps} from "./Chart"
export {useChart, type UseChartValues, type NoTooltipMetadata} from "./hooks/useChart"
export type {UseAxesValues} from "./hooks/useAxes"
export type {AxesState} from "./axes/AxesState"
export type {UseMouseValues, TooltipMouseOverHandlerFn, TooltipMouseLeaveHandlerFn} from "./hooks/useMouse"
export type {UseTooltipValues} from "./hooks/useTooltip"
export {usePlotDimensions, type UsePlotDimensionsValues, type PlotDimensionChangeHandler} from "./hooks/usePlotDimensions"
export {useDataSource, useDataSourceRunning} from "./hooks/useDataSource"
export {useHoveredSeries, type HoveredSeriesValues} from "./hooks/useHoveredSeries"
export {defaultMargin} from "./hooks/defaultPlotDimensions"
export type {Margin, Dimensions} from "./styling/margins"
export type {SvgStyle, SvgStrokeStyle, SvgFillStyle} from "./styling/svgStyle"
export type {CanvasContext, DrawFn, DrawHandle} from "./d3types"

/*
 | AXES
 */
export {ContinuousAxis, type Props as ContinuousAxisProps} from "./axes/ContinuousAxis"
export {OrdinalAxis, type Props as OrdinalAxisProps} from "./axes/OrdinalAxis"
export {EmptyAxis, type Props as EmptyAxisProps} from "./axes/EmptyAxis"
export {
    AxisLocation,
    AxisType,
    defaultAxesFont,
    defaultAxisTickStyle,
    defaultLineStyle,
    type AxesFont,
    type AxisTickStyle,
    type BaseAxis,
    type ContinuousNumericAxis,
    type OrdinalStringAxis,
    type SeriesLineStyle,
    type SeriesStyle,
} from "./axes/axes"
export {AxisInterval} from "./axes/AxisInterval"
export {BaseAxisRange} from "./axes/BaseAxisRange"
export {ContinuousAxisRange} from "./axes/ContinuousAxisRange"
export {OrdinalAxisRange} from "./axes/OrdinalAxisRange"
export type {AutoScale} from "./axes/autoScale"

/*
 | PLOTS
 */
export {ScatterPlot, type Props as ScatterPlotProps} from "./plots/ScatterPlot"
export {RasterPlot, type Props as RasterPlotProps} from "./plots/RasterPlot"
export {PoincarePlot, type Props as PoincarePlotProps, type PoincarePlotZoomState} from "./plots/PoincarePlot"
export {BarPlot, type Props as BarPlotProps, type BarPlotZoomState, type BarChartElementId} from "./plots/BarPlot"
export {OutlierPlot, type Props as OutlierPlotProps, type OutlierBandTooltipMetadata} from "./plots/OutlierPlot"
export {
    GeoPlot,
    type GeoAggregateOptions,
    type GeoFadeOptions,
    type GeoMapColors,
    type Props as GeoPlotProps,
} from "./plots/GeoPlot"
export {HeatmapPlot, type Props as HeatmapPlotProps} from "./plots/HeatmapPlot"
export {HeatmapPlotOrdinal2D, type Props as HeatmapPlotOrdinal2DProps} from "./plots/HeatmapPlotOrdinal2D"
export {HeatmapPlotContinuous2D, type Props as HeatmapPlotContinuous2DProps} from "./plots/HeatmapPlotContinuous2D"
export {type ContinuousZoomState} from "./plots/hooks/useContinuousZoomPan"
export {type Aggregation, type AggregationFunction, type AggregationName} from "./plots/plot-utils/aggregation"
export {type GridCell} from "./plots/plot-utils/pointGrid"
export {type MissingDataPolicy} from "./plots/plot-utils/missingData"
export {type TimeCell} from "./plots/plot-utils/timeCells"
export {type OrdinalCell} from "./plots/plot-utils/ordinalBins"
export {type CellInterpolation} from "./plots/plot-utils/smoothGrid"
export {type OrdinalZoomState} from "./plots/hooks/useOrdinalZoomPan"
export type {ZoomFractions} from "./plots/plot-utils/ordinalZoom";
export {GeoProjections, type GeoPlotViewState, type GeoProjectionName} from "./plots/geo-utils/geoProjections"
export {type GeoTooltipMetadata} from "./plots/geo-utils/geoMarkers"
export {type GeoFlash, type GeoFlashOptions} from "./plots/geo-utils/geoFlashes"
export {type GeoBox as GeoViewBox, type GeoDetail, type GeoLayer, type GeoMapData} from "./plots/geo-utils/geoLayers"
export {type ErrorDisplay} from "./plots/plot-utils/errorBars"
export {assignAxes, type AxesAssignment, type Series} from "./plots/plot-utils/plot"
export {NoCurveFactory, BAR_CHART_TOOLTIP_PROVIDER_IDS} from "./plots/plot-utils/constants"
export {
    DEFAULT_LINE_COLOR_STEPS,
    DEFAULT_LINE_END_COLOR,
    DEFAULT_LINE_START_COLOR,
    lineColorScale,
} from "./plots/plot-utils/colorizedLine"
export {TimeWindowBehavior} from "./subscriptions/viewDrivers"
export {scaledClock, type ScaledClock, type StreamClock} from "./subscriptions/streamClock"

/*
 | STYLING
 */
export {
    defaultBarSeriesStyle,
    defaultMeanValueLineStyle,
    defaultMinMaxBarStyle,
    defaultValueLineStyle,
    defaultWindowedMeanValueLineStyle,
    defaultWindowedMinMaxBarStyle,
    type BarSeriesStyle,
    type BarStyle,
    type LineStyle,
} from "./styling/barPlotStyle"

/*
 | TOOLTIPS
 */
export {Tooltip, type Props as TooltipProps} from "./tooltips/Tooltip"
export {TooltipContent, type TooltipCapture, type TooltipContentProps} from "./tooltips/TooltipContent"
export {useTooltipStyle} from "./tooltips/useTooltipStyle"
export {ScatterPlotTooltipContent, type Props as ScatterPlotTooltipContentProps} from "./tooltips/ScatterPlotTooltipContent"
export {RasterPlotTooltipContent, type Props as RasterPlotTooltipContentProps} from "./tooltips/RasterPlotTooltipContent"
export {PoincarePlotTooltipContent, type Props as PoincarePlotTooltipContentProps} from "./tooltips/PoincarePlotTooltipContent"
export {BarPlotTooltipContent, type Props as BarPlotTooltipContentProps} from "./tooltips/BarPlotTooltipContent"
export {OutlierPlotTooltipContent, type Props as OutlierPlotTooltipContentProps} from "./tooltips/OutlierPlotTooltipContent"
export {GeoPlotTooltipContent, type Props as GeoPlotTooltipContentProps} from "./tooltips/GeoPlotTooltipContent"
export {
    HeatmapTooltipContent,
    type HeatmapTooltipMetadata,
    type Props as HeatmapTooltipContentProps,
} from "./tooltips/HeatmapTooltipContent"
export {
    HeatmapOrdinal2DTooltipContent,
    type HeatmapOrdinal2DTooltipMetadata,
    type Props as HeatmapOrdinal2DTooltipContentProps,
} from "./tooltips/HeatmapOrdinal2DTooltipContent"
export {
    HeatmapContinuous2DTooltipContent,
    type HeatmapContinuous2DTooltipMetadata,
    type Props as HeatmapContinuous2DTooltipContentProps,
} from "./tooltips/HeatmapContinuous2DTooltipContent"
export {DefaultOutlierTooltipContent} from "./tooltips/DefaultOutlierTooltipContent"
export {
    useOutlierTooltip,
    type OutlierTooltipContentFormatters,
    type OutlierTooltipContextValue,
    type OutlierTooltipData,
} from "./tooltips/useOutlierTooltip"
export type {TooltipData, TooltipContentProvider} from "./hooks/useTooltip"
export {
    defaultTooltipStyle,
    type RasterTooltipMetadata,
    type ScatterTooltipMetadata,
    type ScatterTooltipPoints,
    type TooltipStyle,
} from "./tooltips/tooltipUtils"

/*
 | TRACKERS AND LEGENDS
 */
export {Tracker, type Props as TrackerProps, type TrackerAxisInfo, type TrackerAxisUpdate} from "./trackers/Tracker"
export {
    defaultTrackerLabelFont,
    defaultTrackerStyle,
    TrackerLabelLocation,
    type TrackerLabelFont,
    type TrackerStyle,
} from "./trackers/trackerUtils"
export {Legend, type Props as LegendProps, type LegendStyle} from "./legends/Legend"
export {defaultLegendStyle, LegendLocation} from "./legends/constants"
export {ColorBar, LiveColorBar, type Props as ColorBarProps} from "./legends/ColorBar"
export {RangeStore} from "./legends/rangeStore"

/*
 | DATA SOURCES
 */
export {
    BaseStreamingDataSource,
    type DataGenerator,
    type StreamingDataSource,
} from "./datasources/StreamingDataSource"
export {
    TimeSeriesDataSource,
    type TimeGroupFor,
    type TimeSeriesDataSourceOptions,
} from "./datasources/timeSeriesDataSource"
export {IteratesDataSource, type IteratesDataSourceOptions} from "./datasources/iteratesDataSource"
export {GeoDataSource, type GeoDataSourceOptions} from "./datasources/geoDataSource"
export {
    byGridCell,
    byLocation,
    bySensor,
    countOf,
    formatMeasure,
    latestOf,
    maxOf,
    meanOf,
    measureOf,
    minOf,
    reduceOf,
    sumOf,
    type GeoAggregate,
    type GeoAggregateGroup,
    type GeoBinning,
    type GeoCellBounds,
    type GeoMeasure,
    type GeoMeasureOptions,
    type GeoReducer,
    type GeoRollup,
} from "./datasources/geoRollups"
export {
    OrdinalDataSource,
    type OrdinalDataSourceOptions,
    type WindowedOrdinalStats,
} from "./datasources/ordinalDataSource"
export {type PointDataSourceOptions} from "./datasources/PointDataSource"
export {Continuous2DDataSource, type Continuous2DDataSourceOptions} from "./datasources/continuous2DDataSource"
export {Ordinal2DDataSource, type Ordinal2DDataSourceOptions} from "./datasources/ordinal2DDataSource"
export {OutlierDataSource, type OutlierDataSourceOptions} from "./datasources/outlierDataSource"

/*
 | SERIES AND CHART DATA
 */
export {type ChartData} from "./observables/ChartData"
export {
    DEFAULT_COMPACTING_SIZE,
    emptySeries,
    emptySeriesFor,
    seriesFrom,
    type BaseSeries,
} from "./series/baseSeries"

// time series (scatter, raster, and heatmap)
export {datumOf, timeSeriesFromTuples, type Datum, type DatumError, type TimeSeries} from "./series/timeSeries"
export {
    initialTimeSeriesChartData,
    type TimeSeriesChartData,
} from "./series/timeSeriesChartData"

// iterates (Poincaré)
export {
    iterateDatumOf,
    iterateSeriesFromTuples,
    type IterateDatum,
    type IterateSeries,
} from "./series/iterateSeries"
export {iteratesObservable, type IterateChartData} from "./observables/iterates"

// ordinals (bar, and the heatmap with two category axes)
export {
    calculateOrdinalStats,
    initialOrdinalChartData,
    ordinalDatumOf,
    ordinateSeriesFromTuples,
    type OrdinalDatum,
    type OrdinalSeries,
} from "./series/ordinalSeries"
export {
    ordinalsObservable,
    type OrdinalChartData,
    type OrdinalDatumExtremum,
    type OrdinalStats,
    type OrdinalValueStats,
} from "./observables/ordinals"

export {ordinal2DChartDataOf, type Ordinal2DChartData} from "./observables/ordinals2d"
export {continuous2DChartDataOf, type Continuous2DChartData} from "./observables/continuous2d"
export {continuous2DDatumOf, type Continuous2DDatum, type Continuous2DSeries} from "./series/continuous2DSeries"

// outliers
export {
    outlierBoundsFor,
    outlierDatumFor,
    outlierSeriesFor,
    outlierSeriesFrom,
    type OutlierBounds,
    type OutlierDatum,
    type OutlierSeries,
} from "./series/outlierSeries"
export type {OutlierChartData} from "./observables/outliers"

// geo (sensor events at places on the earth)
export {geoDatumOf, geoSeriesFrom, type GeoDatum, type GeoSeries} from "./series/geoSeries"
export {geoChartDataOf, type GeoChartData} from "./observables/geo"

/*
 | FILTERS AND FORMATTING
 */
export {isSafeRegex, literalFilter, regexFilter} from "./filters/regexFilter"
export {
    formatChange,
    formatLatLon,
    formatNumber,
    formatTime,
    formatTimeChange,
    formatValue,
    formatValueChange,
    noop,
} from "./utils"
