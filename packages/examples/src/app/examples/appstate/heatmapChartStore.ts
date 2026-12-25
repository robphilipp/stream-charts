import type {UseBoundStore} from "zustand";
import {create, type StoreApi} from 'zustand';
import {
    TimeSeriesDataSource,
    type DataGenerator,
    type TimeSeries,
    type TimeSeriesChartData,
} from "stream-charts";
import {DEFAULT_BIN_SIZE, rateDataObservable} from "../dataproviders/placeCellData.ts";
import type {ColorScaleName} from "../options/colorScales.ts";
import {createInitialVisibility} from "../options/visibility.ts";
import {devtools} from "zustand/middleware";
import {type DataSourceSlice, dataSourceSlice} from "./stateslices/dataSourceStateSlice.ts";
import {
    type VisibilitySlice,
    visibilitySliceStateCreator,
    type VisibilityStateSlice
} from "./stateslices/visibilityStateSlice.ts";

export type Range = [start: number, end: number]

/*
    set up the data state
 */
export const DEFAULT_DATA_UPDATE_PERIOD = 25

/**
 * Creates the firing-rate generator for the specified update period and bin size. The data source calls it with
 * its *current* series each time it starts, so Run after Pause continues from the latest data
 * rather than starting over.
 * @param updatePeriod The period (ms) between updates
 * @param binSize The length (ms) of the time bins
 * @return The data generator
 */
const rates = (updatePeriod: number, binSize: number): DataGenerator<TimeSeriesChartData, TimeSeries> =>
    currentSeries => rateDataObservable(currentSeries, updatePeriod, binSize)

/**
 * Creates the chart's data source
 * @param initialData The initial series (owned by the data source from here on)
 * @param dataUpdatePeriod The period (ms) between updates
 * @param binSize The length (ms) of the time bins
 * @param dropAfterMs Data older than this (ms) is dropped
 * @return The data source
 */
const newDataSource = (
    initialData: Array<TimeSeries>,
    dataUpdatePeriod: number,
    binSize: number,
    dropAfterMs: number
): TimeSeriesDataSource =>
    new TimeSeriesDataSource({initialData, generator: rates(dataUpdatePeriod, binSize), dropDataAfter: dropAfterMs})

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
type HeatmapChartState = {
    xAxisRange: Range
    filterValue: string
    dropAfterMs: number
    numberOfSeries: number
    windowingTime: number
    // whether the time axes scroll smoothly between data updates (the plot's `withCadence`)
    cadence: boolean
    dataUpdatePeriod: number
    // the length (ms) of the time bins
    binSize: number
    // the color scale the user picked, or `undefined` for the one that suits the theme
    colorScale: ColorScaleName | undefined
    // whether the top of the colors follows the data, or is fixed
    autoScaleColors: boolean
}

const initialState: HeatmapChartState = {
    xAxisRange: [0, 10_000],
    filterValue: '',
    dropAfterMs: 20_000,
    numberOfSeries: 32,
    windowingTime: 50,
    cadence: true,
    dataUpdatePeriod: DEFAULT_DATA_UPDATE_PERIOD,
    binSize: DEFAULT_BIN_SIZE,
    colorScale: undefined,
    autoScaleColors: false,
}

type HeatmapChartActions = {
    setXAxisRange: (range: Range) => void
    setFilterValue: (filterValue: string) => void
    setDropAfterMs: (dropAfterMs: number) => void
    setNumberOfSeries: (numberOfSeries: number) => void
    setWindowingTime: (windowingTime: number) => void
    setCadence: (cadence: boolean) => void
    setDataUpdatePeriod: (dataUpdatePeriod: number) => void
    setBinSize: (binSize: number) => void
    setColorScale: (colorScale: ColorScaleName) => void
    setAutoScaleColors: (autoScaleColors: boolean) => void
    reset: () => void
}

type HeatmapChartStore = HeatmapChartState & HeatmapChartActions &
    DataSourceSlice<TimeSeriesDataSource, TimeSeries> &
    VisibilitySlice

export const useHeatmapChartStore: UseBoundStore<StoreApi<HeatmapChartStore>> = create<HeatmapChartStore>()(
    devtools<HeatmapChartStore>((set, get, store) => ({
        ...initialState,
        // the data source (which owns the data generator's subscription and the series), and
        // whether it's running
        ...dataSourceSlice<TimeSeriesDataSource, TimeSeries>(
            set,
            get,
            newDataSource([], initialState.dataUpdatePeriod, initialState.binSize, initialState.dropAfterMs),
            initialData => newDataSource(initialData, get().dataUpdatePeriod, get().binSize, get().dropAfterMs)
        ),

        setXAxisRange: (range: Range) => set({xAxisRange: range}),

        // the compiled regex is derived from this in the component, so its reference only
        // changes when the filter value actually changes
        setFilterValue: filterValue => set({filterValue}),

        setColorScale: (colorScale: ColorScaleName) => set({colorScale}),

        setAutoScaleColors: (autoScaleColors: boolean) => set({autoScaleColors}),

        // holds status of the visibility for tooltip and tracker
        ...createVisibilitySlice(set, get, store),

        // data retention belongs to the data source, so keep it in step
        setDropAfterMs: (dropAfterMs: number): void => {
            get().dataSource.setDropDataAfter(dropAfterMs)
            set({dropAfterMs})
        },

        setNumberOfSeries: (numberOfSeries: number) => set({numberOfSeries}),

        setWindowingTime: (windowingTime: number) => set({windowingTime}),

        setCadence: (cadence: boolean) => set({cadence}),

        // the update period (like the bin size) is baked into the generator, so give the data source a new one (only
        // possible while stopped, which is the only time the control is enabled)
        setDataUpdatePeriod: (dataUpdatePeriod: number): void => {
            get().dataSource.setGenerator(rates(dataUpdatePeriod, get().binSize))
            set({dataUpdatePeriod})
        },

        // (the data the chart already holds keeps its bins, so the old and new ones can be compared)
        setBinSize: (binSize: number): void => {
            get().dataSource.setGenerator(rates(get().dataUpdatePeriod, binSize))
            set({binSize})
        },

        // resets the settings, and replaces the data source with an empty one (which disposes of,
        // and so stops, the current one) -- the chart re-seeds it with its initial data
        reset: (): void => {
            set({...initialState, ...initialVisibilityState})
            get().setInitialData([])
        }
    })));
