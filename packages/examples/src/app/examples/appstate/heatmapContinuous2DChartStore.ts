import type {UseBoundStore} from "zustand";
import {create, type StoreApi} from 'zustand';
import {
    Continuous2DDataSource,
    type AggregationName,
    type CellInterpolation,
    type DataGenerator,
    type MissingDataPolicy,
    type Continuous2DChartData,
    type Continuous2DSeries,
    type ContinuousZoomState,
} from "stream-charts";
import {DEFAULT_TIME_BIN_SIZE, pointDataObservable} from "../dataproviders/wavePointData.ts";
import {type ColorScaleName, DEFAULT_COLOR_LEVELS} from "../options/colorScales.ts";
import {createInitialVisibility} from "../options/visibility.ts";
import {devtools} from "zustand/middleware";
import {type DataSourceSlice, dataSourceSlice} from "./stateslices/dataSourceStateSlice.ts";
import {
    type VisibilitySlice,
    visibilitySliceStateCreator,
    type VisibilityStateSlice
} from "./stateslices/visibilityStateSlice.ts";

/*
    set up the data state
 */
const DEFAULT_DATA_UPDATE_PERIOD = 25
const DEFAULT_CELL_SIZE = 0.25

/**
 * Creates the generator of the sensors' points for the specified update period. The data source calls it with
 * its *current* series each time it starts, so Run after Pause continues from the latest data.
 * @param updatePeriod The period (ms) between updates
 * @return The data generator
 */
const points = (updatePeriod: number): DataGenerator<Continuous2DChartData, Continuous2DSeries> =>
    currentSeries => pointDataObservable(currentSeries, updatePeriod)

/**
 * How long the data source keeps the points
 * @param settings The drop-after setting, and the length of the plot's time bin (ms)
 * @return The time (ms): that of the drop-after setting, but at least as long as the plot needs the points
 */
const keepMsFor = ({dropAfterMs, timeBinSize}: {dropAfterMs: number, timeBinSize: number}): number =>
    Math.max(dropAfterMs, timeBinSize)

/**
 * Creates the chart's data source
 * @param initialData The initial series (owned by the data source from here on)
 * @param dataUpdatePeriod The period (ms) between updates
 * @param keepMs Points older than this (ms) are dropped (see {@link keepMsFor})
 * @return The data source
 */
const newDataSource = (initialData: Array<Continuous2DSeries>, dataUpdatePeriod: number, keepMs: number): Continuous2DDataSource =>
    new Continuous2DDataSource({initialData, generator: points(dataUpdatePeriod), dropDataAfter: keepMs})

/*
    set up the visibility state
 */
const initialVisibilityState: VisibilityStateSlice = {
    visibility: createInitialVisibility()
}
const createVisibilitySlice = visibilitySliceStateCreator(initialVisibilityState)

/*
    pull all the slices together
 */
type HeatmapContinuous2DChartState = {
    filterValue: string
    windowingTime: number
    dataUpdatePeriod: number
    dropAfterMs: number
    // the length (ms) of the plot's time bin
    timeBinSize: number
    // the size of the heatmap's cells (m)
    xBinSize: number
    yBinSize: number
    // how a cell's points are turned into its value
    aggregation: AggregationName
    // what the plot does about cells without data
    missingData: MissingDataPolicy
    // how the values between the cells' centers are filled in, and the number of colors
    interpolation: CellInterpolation
    colorLevels: number
    // the color scale the user picked, or `undefined` for the one that suits the theme
    colorScale: ColorScaleName | undefined
    // whether the range of the colors follows the data, or is fixed
    autoScaleColors: boolean
    // the plot's zoom and pan (undefined when never zoomed or panned), handed back to the plot when it
    // remounts so that navigating away and back doesn't reset the zoom
    zoomState: ContinuousZoomState | undefined
}

const initialState: HeatmapContinuous2DChartState = {
    filterValue: '',
    windowingTime: 25,
    dataUpdatePeriod: DEFAULT_DATA_UPDATE_PERIOD,
    dropAfterMs: 10_000,
    timeBinSize: DEFAULT_TIME_BIN_SIZE,
    xBinSize: DEFAULT_CELL_SIZE,
    yBinSize: DEFAULT_CELL_SIZE,
    aggregation: 'mean',
    missingData: 'hatch',
    interpolation: 'none',
    colorLevels: DEFAULT_COLOR_LEVELS,
    colorScale: undefined,
    autoScaleColors: false,
    zoomState: undefined,
}

type HeatmapContinuous2DChartActions = {
    setFilterValue: (filterValue: string) => void
    setWindowingTime: (windowingTime: number) => void
    setDataUpdatePeriod: (dataUpdatePeriod: number) => void
    setDropAfterMs: (dropAfterMs: number) => void
    setTimeBinSize: (timeBinSize: number) => void
    setXBinSize: (xBinSize: number) => void
    setYBinSize: (yBinSize: number) => void
    setAggregation: (aggregation: AggregationName) => void
    setMissingData: (missingData: MissingDataPolicy) => void
    setInterpolation: (interpolation: CellInterpolation) => void
    setColorLevels: (colorLevels: number) => void
    setColorScale: (colorScale: ColorScaleName) => void
    setAutoScaleColors: (autoScaleColors: boolean) => void
    setZoomState: (zoomState: ContinuousZoomState) => void
    reset: () => void
}

type HeatmapContinuous2DChartStore = HeatmapContinuous2DChartState & HeatmapContinuous2DChartActions &
    DataSourceSlice<Continuous2DDataSource, Continuous2DSeries> &
    VisibilitySlice

export const useHeatmapContinuous2DChartStore: UseBoundStore<StoreApi<HeatmapContinuous2DChartStore>> = create<HeatmapContinuous2DChartStore>()(
    devtools<HeatmapContinuous2DChartStore>((set, get, store) => ({
        ...initialState,
        // the data source (which owns the data generator's subscription and the series), and
        // whether it's running
        ...dataSourceSlice<Continuous2DDataSource, Continuous2DSeries>(
            set,
            get,
            newDataSource([], initialState.dataUpdatePeriod, keepMsFor(initialState)),
            initialData => newDataSource(initialData, get().dataUpdatePeriod, keepMsFor(get()))
        ),

        // the compiled regex is derived from this in the component, so its reference only
        // changes when the filter value actually changes
        setFilterValue: filterValue => set({filterValue}),

        // holds status of the visibility for tooltip, tracker, and axes highlighting
        ...createVisibilitySlice(set, get, store),

        setWindowingTime: (windowingTime: number) => set({windowingTime}),

        // the update period is baked into the generator, so give the data source a new one (only
        // possible while stopped, which is the only time the control is enabled)
        setDataUpdatePeriod: (dataUpdatePeriod: number): void => {
            get().dataSource.setGenerator(points(dataUpdatePeriod))
            set({dataUpdatePeriod})
        },

        // data retention belongs to the data source, so keep it in step
        setDropAfterMs: (dropAfterMs: number): void => {
            get().dataSource.setDropDataAfter(keepMsFor({...get(), dropAfterMs}))
            set({dropAfterMs})
        },

        setTimeBinSize: (timeBinSize: number): void => {
            get().dataSource.setDropDataAfter(keepMsFor({...get(), timeBinSize}))
            set({timeBinSize})
        },

        setXBinSize: (xBinSize: number) => set({xBinSize}),

        setYBinSize: (yBinSize: number) => set({yBinSize}),

        setAggregation: (aggregation: AggregationName) => set({aggregation}),

        setMissingData: (missingData: MissingDataPolicy) => set({missingData}),

        setInterpolation: (interpolation: CellInterpolation) => set({interpolation}),

        setColorLevels: (colorLevels: number) => set({colorLevels}),

        setColorScale: (colorScale: ColorScaleName) => set({colorScale}),

        setAutoScaleColors: (autoScaleColors: boolean) => set({autoScaleColors}),

        setZoomState: (zoomState: ContinuousZoomState) => set({zoomState}),

        // resets the settings (including the zoom), and replaces the data source with an empty one
        // (which disposes of, and so stops, the current one) -- the chart re-seeds it with its
        // initial data
        reset: (): void => {
            set({...initialState, ...initialVisibilityState})
            get().setInitialData([])
        }
    })));
