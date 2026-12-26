import type {UseBoundStore} from "zustand";
import {create, type StoreApi} from 'zustand';
import {
    TimeSeriesDataSource,
    type AggregationName,
    type DataGenerator,
    type MissingDataPolicy,
    type TimeSeries,
    type TimeSeriesChartData,
} from "stream-charts";
import {rateDataObservable} from "../dataproviders/waveRateData.ts";
import type {ColorScaleName} from "../options/colorScales.ts";
import {REAL_TIME_SPEED} from "../options/speeds.ts";
import {createInitialVisibility} from "../options/visibility.ts";
import {devtools} from "zustand/middleware";
import {type ClockSlice, clockSlice, createClock} from "./stateslices/clockStateSlice.ts";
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
// the simulation's clock, which the data generator and the chart share
const clock = createClock()

/**
 * Creates the firing-rate generator for the specified update period. The data source calls it with its
 * *current* series each time it starts, so Run after Pause continues from the latest data rather than
 * starting over.
 * @param updatePeriod The period (ms) between updates
 * @return The data generator
 */
const rates = (updatePeriod: number): DataGenerator<TimeSeriesChartData, TimeSeries> =>
    currentSeries => rateDataObservable(currentSeries, updatePeriod, clock)

/**
 * Creates the chart's data source
 * @param initialData The initial series (owned by the data source from here on)
 * @param dataUpdatePeriod The period (ms) between updates
 * @param dropAfterMs Data older than this (ms) is dropped
 * @return The data source
 */
const newDataSource = (
    initialData: Array<TimeSeries>,
    dataUpdatePeriod: number,
    dropAfterMs: number
): TimeSeriesDataSource =>
    new TimeSeriesDataSource({initialData, generator: rates(dataUpdatePeriod), dropDataAfter: dropAfterMs})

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
    // the length (ms) of the plot's time bins
    timeBinSize: number
    // how a cell's readings are turned into its value
    aggregation: AggregationName
    // what the plot does about cells without data
    missingData: MissingDataPolicy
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
    timeBinSize: 25,
    aggregation: 'mean',
    missingData: 'hatch',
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
    setTimeBinSize: (timeBinSize: number) => void
    setAggregation: (aggregation: AggregationName) => void
    setMissingData: (missingData: MissingDataPolicy) => void
    setColorScale: (colorScale: ColorScaleName) => void
    setAutoScaleColors: (autoScaleColors: boolean) => void
    reset: () => void
}

type HeatmapChartStore = HeatmapChartState & HeatmapChartActions &
    DataSourceSlice<TimeSeriesDataSource, TimeSeries> &
    ClockSlice &
    VisibilitySlice

export const useHeatmapChartStore: UseBoundStore<StoreApi<HeatmapChartStore>> = create<HeatmapChartStore>()(
    devtools<HeatmapChartStore>((set, get, store) => ({
        ...initialState,
        // the data source (which owns the data generator's subscription and the series), and
        // whether it's running
        ...dataSourceSlice<TimeSeriesDataSource, TimeSeries>(
            set,
            get,
            newDataSource([], initialState.dataUpdatePeriod, initialState.dropAfterMs),
            initialData => newDataSource(initialData, get().dataUpdatePeriod, get().dropAfterMs)
        ),

        setXAxisRange: (range: Range) => set({xAxisRange: range}),

        // the compiled regex is derived from this in the component, so its reference only
        // changes when the filter value actually changes
        setFilterValue: filterValue => set({filterValue}),

        setColorScale: (colorScale: ColorScaleName) => set({colorScale}),

        setAutoScaleColors: (autoScaleColors: boolean) => set({autoScaleColors}),

        // the simulation's clock, and its speed
        ...clockSlice(set, clock),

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

        // the update period is baked into the generator, so give the data source a new one (only
        // possible while stopped, which is the only time the control is enabled)
        setDataUpdatePeriod: (dataUpdatePeriod: number): void => {
            get().dataSource.setGenerator(rates(dataUpdatePeriod))
            set({dataUpdatePeriod})
        },

        setTimeBinSize: (timeBinSize: number) => set({timeBinSize}),

        setAggregation: (aggregation: AggregationName) => set({aggregation}),

        setMissingData: (missingData: MissingDataPolicy) => set({missingData}),

        // resets the settings, and replaces the data source with an empty one (which disposes of,
        // and so stops, the current one) -- the chart re-seeds it with its initial data
        reset: (): void => {
            get().setSpeed(REAL_TIME_SPEED)
            set({...initialState, ...initialVisibilityState})
            get().setInitialData([])
        }
    })));
