import type {UseBoundStore} from "zustand";
import {create, type StoreApi} from 'zustand';
import {
    Ordinal2DDataSource,
    type AggregationName,
    type CellInterpolation,
    type DataGenerator,
    type MissingDataPolicy,
    type Ordinal2DChartData,
    type OrdinalSeries,
    type OrdinalZoomState,
} from "stream-charts";
import {COLUMNS, DEFAULT_TIME_BIN_SIZE, waveDataObservable} from "../dataproviders/waveData.ts";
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

/**
 * Creates the generator of the waves for the specified update period. The data source calls it with
 * its *current* series each time it starts, so Run after Pause continues from the latest data.
 * @param updatePeriod The period (ms) between updates
 * @return The data generator
 */
const waves = (updatePeriod: number): DataGenerator<Ordinal2DChartData, OrdinalSeries> =>
    currentSeries => waveDataObservable(currentSeries, COLUMNS, updatePeriod)

/**
 * How long the data source keeps the points
 * @param settings The drop-after setting, and the length of the plot's time bin (ms)
 * @return The time (ms): that of the drop-after setting, but at least as long as the plot needs the points
 */
const keepMsFor = ({dropAfterMs, timeBinSize}: {dropAfterMs: number, timeBinSize: number}): number =>
    Math.max(dropAfterMs, timeBinSize)

/**
 * Creates the chart's data source.
 * @param initialData The initial series (owned by the data source from here on)
 * @param dataUpdatePeriod The period (ms) between updates
 * @param keepMs Points older than this (ms) are dropped (see {@link keepMsFor})
 * @return The data source
 */
const newDataSource = (initialData: Array<OrdinalSeries>, dataUpdatePeriod: number, keepMs: number): Ordinal2DDataSource =>
    new Ordinal2DDataSource({initialData, generator: waves(dataUpdatePeriod), dropDataAfter: keepMs})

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
type HeatmapOrdinal2DChartState = {
    filterValue: string
    windowingTime: number
    dataUpdatePeriod: number
    dropAfterMs: number
    // the length (ms) of the plot's time bin
    timeBinSize: number
    // how a cell's readings are turned into its value
    aggregation: AggregationName
    // what the plot does about cells without data
    missingData: MissingDataPolicy
    // the color scale the user picked, or `undefined` for the one that suits the theme
    colorScale: ColorScaleName | undefined
    // whether the range of the colors follows the data, or is fixed
    autoScaleColors: boolean
    // how the values between the cells' centers are filled in, and the number of colors
    interpolation: CellInterpolation
    colorLevels: number
    // the plot's zoom and pan (undefined when never zoomed or panned), handed back to the plot when it
    // remounts so that navigating away and back doesn't reset the zoom
    zoomState: OrdinalZoomState | undefined
}

const initialState: HeatmapOrdinal2DChartState = {
    filterValue: '',
    windowingTime: 25,
    dataUpdatePeriod: DEFAULT_DATA_UPDATE_PERIOD,
    dropAfterMs: 10_000,
    timeBinSize: DEFAULT_TIME_BIN_SIZE,
    aggregation: 'mean',
    missingData: 'hatch',
    colorScale: undefined,
    autoScaleColors: false,
    interpolation: 'none',
    colorLevels: DEFAULT_COLOR_LEVELS,
    zoomState: undefined,
}

type HeatmapOrdinal2DChartActions = {
    setFilterValue: (filterValue: string) => void
    setWindowingTime: (windowingTime: number) => void
    setDataUpdatePeriod: (dataUpdatePeriod: number) => void
    setDropAfterMs: (dropAfterMs: number) => void
    setTimeBinSize: (timeBinSize: number) => void
    setAggregation: (aggregation: AggregationName) => void
    setMissingData: (missingData: MissingDataPolicy) => void
    setColorScale: (colorScale: ColorScaleName) => void
    setAutoScaleColors: (autoScaleColors: boolean) => void
    setInterpolation: (interpolation: CellInterpolation) => void
    setColorLevels: (colorLevels: number) => void
    setZoomState: (zoomState: OrdinalZoomState) => void
    reset: () => void
}

type HeatmapOrdinal2DChartStore = HeatmapOrdinal2DChartState & HeatmapOrdinal2DChartActions &
    DataSourceSlice<Ordinal2DDataSource, OrdinalSeries> &
    VisibilitySlice

export const useHeatmapOrdinal2DChartStore: UseBoundStore<StoreApi<HeatmapOrdinal2DChartStore>> = create<HeatmapOrdinal2DChartStore>()(
    devtools<HeatmapOrdinal2DChartStore>((set, get, store) => ({
        ...initialState,
        // the data source (which owns the data generator's subscription and the series), and
        // whether it's running
        ...dataSourceSlice<Ordinal2DDataSource, OrdinalSeries>(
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
            get().dataSource.setGenerator(waves(dataUpdatePeriod))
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

        setAggregation: (aggregation: AggregationName) => set({aggregation}),

        setMissingData: (missingData: MissingDataPolicy) => set({missingData}),

        setColorScale: (colorScale: ColorScaleName) => set({colorScale}),

        setAutoScaleColors: (autoScaleColors: boolean) => set({autoScaleColors}),

        setInterpolation: (interpolation: CellInterpolation) => set({interpolation}),

        setColorLevels: (colorLevels: number) => set({colorLevels}),

        setZoomState: (zoomState: OrdinalZoomState) => set({zoomState}),

        // resets the settings (including the zoom), and replaces the data source with an empty one
        // (which disposes of, and so stops, the current one) -- the chart re-seeds it with its
        // initial data
        reset: (): void => {
            set({...initialState, ...initialVisibilityState})
            get().setInitialData([])
        }
    })));
