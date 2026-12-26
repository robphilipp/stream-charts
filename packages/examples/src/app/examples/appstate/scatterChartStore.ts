import type {UseBoundStore} from "zustand";
import {create, type StoreApi} from 'zustand';
import {
    LegendLocation,
    scaledClock,
    TimeSeriesDataSource,
    type ScaledClock,
    type DataGenerator,
    type TimeSeries,
    type TimeSeriesChartData,
} from "stream-charts";
import {randomWeightDataObservable} from "../dataproviders/randomWeightData.ts";
import {REAL_TIME_SPEED, SPEEDS} from "../options/speeds.ts";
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
const DATA_DELTA = 25
const DATA_MIN = 10
const DATA_MAX = 1000
const DEFAULT_DATA_UPDATE_PERIOD = 50

/**
 * The simulation's clock. The data generator and the chart share it, so that the chart's cadence keeps to
 * the speed at which the data's time passes.
 */
const clock: ScaledClock = scaledClock(SPEEDS.get(REAL_TIME_SPEED)!)

/**
 * Creates the random-weight data generator for the specified update period. The data source calls
 * it with its *current* series each time it starts, so Run after Pause continues from the latest
 * accumulated data rather than starting over.
 * @param updatePeriod The period (ms) between generated data points
 * @return The data generator
 */
const randomData = (updatePeriod: number): DataGenerator<TimeSeriesChartData, TimeSeries> =>
    currentSeries => randomWeightDataObservable(currentSeries, DATA_DELTA, updatePeriod, DATA_MIN, DATA_MAX, clock)

/**
 * Creates the chart's data source
 * @param initialData The initial series (owned by the data source from here on)
 * @param dataUpdatePeriod The period (ms) between generated data points
 * @param dropAfterMs Data older than this (ms) is dropped
 * @return The data source
 */
const newDataSource = (initialData: Array<TimeSeries>, dataUpdatePeriod: number, dropAfterMs: number): TimeSeriesDataSource =>
    new TimeSeriesDataSource({initialData, generator: randomData(dataUpdatePeriod), dropDataAfter: dropAfterMs})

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
type ScatterChartState = {
    x1axisRange: Range
    x2axisRange: Range
    filterValue: string
    selectedInterpolationName: string
    dropAfterMs: number
    numberOfSeries: number
    windowingTime: number
    // whether the time axes scroll smoothly between data updates (the plot's `withCadence`)
    cadence: boolean
    // the simulation's speed, relative to real time (its name in `SPEEDS`), and its clock
    speed: string
    clock: ScaledClock
    dataUpdatePeriod: number
    // whether the y-axes auto-scale (grow to fit the data)
    autoScaleYAxes: boolean
    // the auto-scaled y-axes' domains, kept so that their growth survives navigating away and back
    // (undefined until they've been auto-scaled)
    y1AutoScaledDomain: Range | undefined
    y2AutoScaledDomain: Range | undefined
    // where the legend goes (kept here, so that it's still there when returning to the chart)
    legendLocation: LegendLocation
}

const initialState: ScatterChartState = {
    x1axisRange: [0, 10000],
    x2axisRange: [0, 5000],
    filterValue: '',
    selectedInterpolationName: 'curveLinear',
    dropAfterMs: 20_000,
    numberOfSeries: 10,
    windowingTime: 50,
    cadence: false,
    speed: REAL_TIME_SPEED,
    clock,
    dataUpdatePeriod: DEFAULT_DATA_UPDATE_PERIOD,
    autoScaleYAxes: false,
    y1AutoScaledDomain: undefined,
    y2AutoScaledDomain: undefined,
    legendLocation: LegendLocation.EXTERNAL_CONTAINER,
}

type ScatterChartActions = {
    setX1axisRange: (range: Range) => void
    setX2axisRange: (range: Range) => void
    setFilterValue: (filterValue: string) => void
    setSelectedInterpolationName: (name: string) => void
    setDropAfterMs: (dropAfterMs: number) => void
    setNumberOfSeries: (numberOfSeries: number) => void
    setWindowingTime: (windowingTime: number) => void
    setCadence: (cadence: boolean) => void
    setSpeed: (speed: string) => void
    setDataUpdatePeriod: (dataUpdatePeriod: number) => void
    setAutoScaleYAxes: (autoScaleYAxes: boolean) => void
    setY1AutoScaledDomain: (domain: Range) => void
    setY2AutoScaledDomain: (domain: Range) => void
    setLegendLocation: (legendLocation: LegendLocation) => void
    reset: () => void
}

type ScatterChartStore = ScatterChartState & ScatterChartActions &
    DataSourceSlice<TimeSeriesDataSource, TimeSeries> &
    VisibilitySlice

export const useScatterChartStore: UseBoundStore<StoreApi<ScatterChartStore>> = create<ScatterChartStore>()(
    devtools<ScatterChartStore>((set, get, store) => ({
        ...initialState,
        // the data source (which owns the data generator's subscription and the series), and
        // whether it's running
        ...dataSourceSlice<TimeSeriesDataSource, TimeSeries>(
            set,
            get,
            newDataSource([], initialState.dataUpdatePeriod, initialState.dropAfterMs),
            initialData => newDataSource(initialData, get().dataUpdatePeriod, get().dropAfterMs)
        ),

        setX1axisRange: (range: Range) => set({x1axisRange: range}),
        setX2axisRange: (range: Range) => set({x2axisRange: range}),

        // the compiled regex is derived from this in the component, so its reference only
        // changes when the filter value actually changes
        setFilterValue: filterValue => set({filterValue}),

        setLegendLocation: (legendLocation: LegendLocation) => set({legendLocation}),

        // holds status of the visibility for tooltip, tracker, markers, legend
        ...createVisibilitySlice(set, get, store),

        setSelectedInterpolationName: name => set({selectedInterpolationName: name}),

        // data retention belongs to the data source, so keep it in step
        setDropAfterMs: (dropAfterMs: number): void => {
            get().dataSource.setDropDataAfter(dropAfterMs)
            set({dropAfterMs})
        },

        setNumberOfSeries: (numberOfSeries: number) => set({numberOfSeries}),

        setWindowingTime: (windowingTime: number) => set({windowingTime}),

        setCadence: (cadence: boolean) => set({cadence}),

        // (the clock carries on from its current time, so this is safe while running)
        setSpeed: (speed: string): void => {
            clock.setRate(SPEEDS.get(speed) ?? 1)
            set({speed})
        },

        // (turning auto-scaling on, or off, starts the axes afresh)
        setAutoScaleYAxes: (autoScaleYAxes: boolean) =>
            set({autoScaleYAxes, y1AutoScaledDomain: undefined, y2AutoScaledDomain: undefined}),
        setY1AutoScaledDomain: (domain: Range) => set({y1AutoScaledDomain: domain}),
        setY2AutoScaledDomain: (domain: Range) => set({y2AutoScaledDomain: domain}),

        // the update period is baked into the generator, so give the data source a new one (only
        // possible while stopped, which is the only time the control is enabled)
        setDataUpdatePeriod: (dataUpdatePeriod: number): void => {
            get().dataSource.setGenerator(randomData(dataUpdatePeriod))
            set({dataUpdatePeriod})
        },

        // resets the settings, and replaces the data source with an empty one (which disposes of,
        // and so stops, the current one) -- the chart re-seeds it with its initial data
        reset: (): void => {
            get().setSpeed(initialState.speed)
            set({...initialState, ...initialVisibilityState})
            get().setInitialData([])
        }
    })));
