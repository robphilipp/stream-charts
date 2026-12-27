import {scaleLinear} from "d3";
import {Subject} from "rxjs";
import {
    iteratesViewDriverFor,
    geoViewDriverFor,
    latestTimeViewDriverFor,
    ordinalViewDriverFor,
    outlierAxisTimes,
    timeAxisViewDriverFor,
    timeSeriesAxisTimes,
    TimeWindowBehavior,
    type ViewDriverSource,
} from "./viewDrivers";
import {AxesState} from "../axes/AxesState";
import {AxisLocation, AxisType, type ContinuousNumericAxis} from "../axes/axes";
import {ContinuousAxisRange} from "../axes/ContinuousAxisRange";
import {type AxesAssignment, assignAxes} from "../plots/plot-utils/plot";
import {datumOf, type Datum, type TimeSeries} from "../series/timeSeries";
import {seriesFrom} from "../series/baseSeries";
import type {TimeSeriesChartData} from "../series/timeSeriesChartData";
import type {OutlierChartData} from "../observables/outliers";
import type {OutlierDatum} from "../series/outlierSeries";
import {defaultOrdinalStats, type OrdinalChartData} from "../observables/ordinals";
import {ordinal2DChartDataOf, type Ordinal2DChartData} from "../observables/ordinals2d";
import {ordinalDatumOf} from "../series/ordinalSeries";
import type {IterateChartData} from "../observables/iterates";
import {type GeoChartData, geoChartDataOf} from "../observables/geo";
import {geoDatumOf} from "../series/geoSeries";
import {scaledClock, type StreamClock} from "./streamClock";
import {TimeSeriesDataSource} from "../datasources/timeSeriesDataSource";

/**
 * The view drivers only advance the view and ask the plot to redraw -- ingestion is covered by the
 * data-source tests. These cover SCROLL/SQUEEZE, axis routing, cadence anchoring, catch-up, and
 * visibility resync.
 */

function fakeContinuousAxis(domain: [number, number] = [0, 1000]): ContinuousNumericAxis {
    return {
        axisId: 'x-axis-1',
        location: AxisLocation.Bottom,
        axisType: AxisType.ContinuousNumeric,
        scale: scaleLinear().domain(domain),
        update: () => {
        },
        updateFont: () => {
        },
        setHighlighted: () => {
        },
    }
}

function axesStateWith(axisId: string, domain: [number, number] = [0, 1000]): AxesState<ContinuousNumericAxis> {
    return AxesState.from<ContinuousNumericAxis>(new Map([[axisId, fakeContinuousAxis(domain)]]))
}

function chartDataFor(newPoints: Map<string, Array<Datum>>, maxTime: number): TimeSeriesChartData {
    return {
        seriesNames: new Set(newPoints.keys()),
        maxTime,
        maxTimes: new Map(Array.from(newPoints.entries()).map(([name, points]) => [name, points[points.length - 1].x])),
        newPoints,
    }
}

/**
 * A stand-in for a data source: the test pushes updates and sets the latest (ground-truth) time
 */
function fakeSource<CD>(latestTime: number = -Infinity) {
    const chartDataUpdatesObservable = new Subject<CD>()
    let latest = latestTime
    return {
        chartDataUpdatesObservable,
        latestTime: () => latest,
        setLatestTime: (time: number) => {
            latest = time
        },
    }
}

const lastRanges = (mockFn: jest.Mock): Map<string, ContinuousAxisRange> =>
    mockFn.mock.calls[mockFn.mock.calls.length - 1][0] as Map<string, ContinuousAxisRange>

function installRafPolyfill(): void {
    const g = globalThis as unknown as {
        requestAnimationFrame: (cb: (t: number) => void) => number
        cancelAnimationFrame: (id: number) => void
    }
    // a frame every 16 ms (60 Hz), like a display
    g.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 16) as unknown as number
    g.cancelAnimationFrame = (id) => clearTimeout(id)
}

function installDocumentStub(): {getVisibilityChangeListener: () => (() => void) | undefined, setVisible: (visible: boolean) => void} {
    let listener: (() => void) | undefined
    let visible = true
    const g = globalThis as unknown as {document: unknown}
    g.document = {
        get visibilityState() {
            return visible ? 'visible' : 'hidden'
        },
        addEventListener: (_event: string, handler: () => void) => {
            listener = handler
        },
        removeEventListener: (_event: string, handler: () => void) => {
            if (listener === handler) listener = undefined
        },
    }
    return {
        getVisibilityChangeListener: () => listener,
        setVisible: (v: boolean) => {
            visible = v
        },
    }
}

function uninstallGlobalStubs(): void {
    const g = globalThis as unknown as {document?: unknown, requestAnimationFrame?: unknown, cancelAnimationFrame?: unknown}
    delete g.document
    delete g.requestAnimationFrame
    delete g.cancelAnimationFrame
}

/*
    The time-axis driver (see `timeAxisViewDriverFor`) for time-series and outlier data, with and
    without cadence
 */
type RangesHandler = (ranges: Map<string, ContinuousAxisRange>) => void
type CurrentTimeHandler = (axisId: string, end: number) => void

function timeSeriesDriver(
    source: ViewDriverSource<TimeSeriesChartData>,
    windowingTime: number,
    axisAssignments: Map<string, AxesAssignment>,
    xAxesState: AxesState<ContinuousNumericAxis>,
    updateTimingAndPlot: RangesHandler,
    setCurrentTime: CurrentTimeHandler,
    timeWindowBehavior?: TimeWindowBehavior,
    initialTimes?: Map<string, number>,
    dataUpdatePeriod?: number,
) {
    return timeAxisViewDriverFor(
        source, xAxesState, timeSeriesAxisTimes(axisAssignments, xAxesState), updateTimingAndPlot, setCurrentTime,
        {windowingTime, timeWindowBehavior, initialTimes, dataUpdatePeriod}
    )
}

function timeSeriesCadenceDriver(
    source: ViewDriverSource<TimeSeriesChartData>,
    windowingTime: number,
    axisAssignments: Map<string, AxesAssignment>,
    xAxesState: AxesState<ContinuousNumericAxis>,
    updateTimingAndPlot: RangesHandler,
    setCurrentTime: CurrentTimeHandler,
) {
    return timeAxisViewDriverFor(
        source, xAxesState, timeSeriesAxisTimes(axisAssignments, xAxesState), updateTimingAndPlot, setCurrentTime,
        {windowingTime, cadence: true}
    )
}

function outlierDriver(
    source: ViewDriverSource<OutlierChartData<readonly [number]>>,
    windowingTime: number,
    axisAssignments: Map<string, AxesAssignment>,
    xAxesState: AxesState<ContinuousNumericAxis>,
    updateTimingAndPlot: RangesHandler,
    setCurrentTime: CurrentTimeHandler,
    cadence: boolean = false,
) {
    return timeAxisViewDriverFor(
        source, xAxesState, outlierAxisTimes<readonly [number]>(axisAssignments, xAxesState), updateTimingAndPlot, setCurrentTime,
        {windowingTime, cadence}
    )
}

let liveSubscriptions: Array<{unsubscribe: () => void}> = []
afterEach(() => {
    liveSubscriptions.forEach(subscription => subscription.unsubscribe())
    liveSubscriptions = []
    uninstallGlobalStubs()
    jest.useRealTimers()
})

const track = <T extends {unsubscribe: () => void}>(subscription: T): T => {
    liveSubscriptions.push(subscription)
    return subscription
}

describe('timeAxisViewDriverFor, for time series', () => {
    beforeEach(() => jest.useFakeTimers())

    it('advances the (SCROLL) window to cover new data and reports the current time', () => {
        const source = fakeSource<TimeSeriesChartData>()
        const updateTimingAndPlot = jest.fn()
        const setCurrentTime = jest.fn()
        track(timeSeriesDriver(source, 100, new Map(), axesStateWith('x-axis-1'), updateTimingAndPlot, setCurrentTime))

        source.chartDataUpdatesObservable.next(chartDataFor(new Map([['series-a', [datumOf(1500, 42)]]]), 1500))
        jest.advanceTimersByTime(100)

        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.asTuple()).toEqual([500, 1500])
        expect(setCurrentTime).toHaveBeenCalledWith('x-axis-1', 1500)
    })

    it('reports the current time even before the data reaches the end of the window (the zoom pivots on it)', () => {
        const source = fakeSource<TimeSeriesChartData>()
        const updateTimingAndPlot = jest.fn()
        const setCurrentTime = jest.fn()
        track(timeSeriesDriver(source, 100, new Map(), axesStateWith('x-axis-1'), updateTimingAndPlot, setCurrentTime))

        source.chartDataUpdatesObservable.next(chartDataFor(new Map([['series-a', [datumOf(400, 42)]]]), 400))
        jest.advanceTimersByTime(100)

        // the window hasn't scrolled, but "now" is still known
        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.asTuple()).toEqual([0, 1000])
        expect(setCurrentTime).toHaveBeenCalledWith('x-axis-1', 400)
    })

    it('SQUEEZE mode pins the window start at initialStart and widens instead of sliding', () => {
        const source = fakeSource<TimeSeriesChartData>()
        const updateTimingAndPlot = jest.fn()
        track(timeSeriesDriver(
            source, 100, new Map(), axesStateWith('x-axis-1'), updateTimingAndPlot, jest.fn(),
            TimeWindowBehavior.SQUEEZE, new Map([['x-axis-1', 0]]),
        ))

        source.chartDataUpdatesObservable.next(chartDataFor(new Map([['series-a', [datumOf(1500, 42)]]]), 1500))
        jest.advanceTimersByTime(100)

        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.asTuple()).toEqual([0, 1500])
    })

    it('routes a series to its explicitly-assigned axis rather than the default', () => {
        const source = fakeSource<TimeSeriesChartData>()
        const xAxesState = AxesState.from<ContinuousNumericAxis>(new Map([
            ['x-axis-1', fakeContinuousAxis([0, 1000])],
            ['x-axis-2', fakeContinuousAxis([0, 1000])],
        ]))
        const axisAssignments = new Map([['series-b', assignAxes('x-axis-2', 'y-axis-1')]])
        const updateTimingAndPlot = jest.fn()
        track(timeSeriesDriver(source, 100, axisAssignments, xAxesState, updateTimingAndPlot, jest.fn()))

        source.chartDataUpdatesObservable.next(chartDataFor(new Map([['series-a', [datumOf(1500, 1)]], ['series-b', [datumOf(1800, 2)]]]), 1800))
        jest.advanceTimersByTime(100)

        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.end).toBe(1500)
        expect(lastRanges(updateTimingAndPlot).get('x-axis-2')!.current.end).toBe(1800)
    })

    it('batches by count when the data update period is known', () => {
        const source = fakeSource<TimeSeriesChartData>()
        const updateTimingAndPlot = jest.fn()
        // windowingTime 100 / dataUpdatePeriod 50 => flush every 2 updates, regardless of time
        track(timeSeriesDriver(
            source, 100, new Map(), axesStateWith('x-axis-1'), updateTimingAndPlot, jest.fn(),
            TimeWindowBehavior.SCROLL, new Map(), 50,
        ))

        source.chartDataUpdatesObservable.next(chartDataFor(new Map([['series-a', [datumOf(1100, 1)]]]), 1100))
        expect(updateTimingAndPlot).not.toHaveBeenCalled()
        source.chartDataUpdatesObservable.next(chartDataFor(new Map([['series-a', [datumOf(1200, 1)]]]), 1200))
        expect(updateTimingAndPlot).toHaveBeenCalledTimes(2)
    })

    it('leaves the data source running and ingesting when the driver is unsubscribed (plot unmounted)', () => {
        const generator = new Subject<TimeSeriesChartData>()
        const dataSource = new TimeSeriesDataSource({
            initialData: [seriesFrom<Datum>('series-a', [])] as Array<TimeSeries>,
            generator: () => generator,
        })
        dataSource.start()
        const driver = timeSeriesDriver(dataSource, 100, new Map(), axesStateWith('x-axis-1'), jest.fn(), jest.fn())

        driver.unsubscribe()
        generator.next(chartDataFor(new Map([['series-a', [datumOf(10, 1)]]]), 10))

        expect(dataSource.running).toBe(true)
        expect(dataSource.series.get('series-a')!.data.length).toBe(1)
        dataSource.dispose()
    })
})

describe('timeAxisViewDriverFor, for time series, with cadence', () => {
    beforeEach(() => {
        jest.useFakeTimers()
        installRafPolyfill()
    })

    function drive(source: ReturnType<typeof fakeSource<TimeSeriesChartData>>, options: {
        updateTimingAndPlot?: jest.Mock,
        setCurrentTime?: jest.Mock,
    } = {}) {
        return track(timeSeriesCadenceDriver(
            source, 100, new Map(), axesStateWith('x-axis-1'),
            options.updateTimingAndPlot ?? jest.fn(), options.setCurrentTime ?? jest.fn(),
        ))
    }

    it('synchronously catches the axis up to the data source\'s latest time on creation (e.g. after a remount)', () => {
        const source = fakeSource<TimeSeriesChartData>(5000)
        const updateTimingAndPlot = jest.fn()
        drive(source, {updateTimingAndPlot})

        expect(updateTimingAndPlot).toHaveBeenCalled()
        expect((updateTimingAndPlot.mock.calls[0][0] as Map<string, ContinuousAxisRange>).get('x-axis-1')!.current.end).toBe(5000)
    })

    it('does no catch-up when the data source has no data yet', () => {
        const updateTimingAndPlot = jest.fn()
        drive(fakeSource<TimeSeriesChartData>(), {updateTimingAndPlot})
        expect(updateTimingAndPlot).not.toHaveBeenCalled()
    })

    it('never advances the axis on cadence alone when no data has ever been seen', () => {
        const updateTimingAndPlot = jest.fn()
        drive(fakeSource<TimeSeriesChartData>(), {updateTimingAndPlot})
        jest.advanceTimersByTime(200)
        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.asTuple()).toEqual([0, 1000])
    })

    it('advances the axis window on cadence ticks alone once a real anchor exists', () => {
        const setCurrentTime = jest.fn()
        drive(fakeSource<TimeSeriesChartData>(1000), {setCurrentTime})
        setCurrentTime.mockClear()

        jest.advanceTimersByTime(200)

        const lastCall = setCurrentTime.mock.calls[setCurrentTime.mock.calls.length - 1]
        expect(lastCall[0]).toBe('x-axis-1')
        expect(lastCall[1]).toBeGreaterThanOrEqual(1150)
        expect(lastCall[1]).toBeLessThanOrEqual(1250)
    })

    it('corrects the cadence anchor forward when real data overtakes it, instead of drifting behind', () => {
        const source = fakeSource<TimeSeriesChartData>()
        const updateTimingAndPlot = jest.fn()
        drive(source, {updateTimingAndPlot})

        jest.advanceTimersByTime(20)
        source.chartDataUpdatesObservable.next(chartDataFor(new Map([['series-a', [datumOf(50_000, 1)]]]), 50_000))
        jest.advanceTimersByTime(100)
        // the frames since the data arrived have projected the axis on from the data's time
        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.end).toBeGreaterThanOrEqual(50_000)
        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.end).toBeLessThanOrEqual(50_100)

        jest.advanceTimersByTime(50)
        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.end).toBeGreaterThan(50_000)
    })

    it('moves the axis on animation frames only, not when data arrives between them', () => {
        const source = fakeSource<TimeSeriesChartData>(1000)
        const updateTimingAndPlot = jest.fn()
        drive(source, {updateTimingAndPlot})
        jest.advanceTimersByTime(40)
        // data well ahead of the axis, which the driver's 100 ms batching hands over at t = 100,
        // between the frames at t = 96 and t = 112
        source.chartDataUpdatesObservable.next(chartDataFor(new Map([['series-a', [datumOf(3000, 1)]]]), 3000))
        jest.advanceTimersByTime(59)
        const before = lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.end

        // the data has arrived (t = 101), but the axis stays put...
        jest.advanceTimersByTime(2)
        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.end).toBe(before)

        // ...until the next frame moves it to the (corrected) projected time
        jest.advanceTimersByTime(16)
        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.end).toBeGreaterThanOrEqual(3000)
    })

    it('treats real data that carries a current time as data, not as a cadence tick', () => {
        const source = fakeSource<TimeSeriesChartData>()
        const updateTimingAndPlot = jest.fn()
        drive(source, {updateTimingAndPlot})

        source.chartDataUpdatesObservable.next({
            ...chartDataFor(new Map([['series-a', [datumOf(20_000, 1)]]]), 20_000),
            currentTime: 0,
        })
        // the batching hands the data over at t = 100, and the next frame moves the axis
        jest.advanceTimersByTime(120)
        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.end).toBeGreaterThanOrEqual(20_000)
    })

    it('resyncs the axis to the data source\'s latest time when the page becomes visible again', () => {
        const {getVisibilityChangeListener, setVisible} = installDocumentStub()
        const source = fakeSource<TimeSeriesChartData>()
        const updateTimingAndPlot = jest.fn()
        const setCurrentTime = jest.fn()
        drive(source, {updateTimingAndPlot, setCurrentTime})

        // data kept arriving at the source while the page was hidden
        source.setLatestTime(9000)
        updateTimingAndPlot.mockClear()
        setVisible(true)
        getVisibilityChangeListener()!()

        expect((updateTimingAndPlot.mock.calls[0][0] as Map<string, ContinuousAxisRange>).get('x-axis-1')!.current.end).toBe(9000)
        expect(setCurrentTime).toHaveBeenCalledWith('x-axis-1', 9000)
    })

    it('does not resync when the visibilitychange listener fires while still hidden', () => {
        const {getVisibilityChangeListener, setVisible} = installDocumentStub()
        const source = fakeSource<TimeSeriesChartData>()
        const updateTimingAndPlot = jest.fn()
        drive(source, {updateTimingAndPlot})

        source.setLatestTime(9000)
        updateTimingAndPlot.mockClear()
        setVisible(false)
        getVisibilityChangeListener()!()

        expect(updateTimingAndPlot).not.toHaveBeenCalled()
    })

    it('removes the visibilitychange listener and stops cadence when unsubscribed', () => {
        const {getVisibilityChangeListener} = installDocumentStub()
        const updateTimingAndPlot = jest.fn()
        const subscription = drive(fakeSource<TimeSeriesChartData>(1000), {updateTimingAndPlot})

        expect(getVisibilityChangeListener()).toBeDefined()
        subscription.unsubscribe()
        expect(getVisibilityChangeListener()).toBeUndefined()

        updateTimingAndPlot.mockClear()
        jest.advanceTimersByTime(500)
        expect(updateTimingAndPlot).not.toHaveBeenCalled()
    })
})

describe('timeAxisViewDriverFor, with cadence and a clock', () => {
    beforeEach(() => {
        jest.useFakeTimers()
        installRafPolyfill()
    })

    /** Drives an axis with the clock, and records the stream time that each frame moves it to */
    function driveWith(clock: StreamClock | undefined, latestTime: number = 1000) {
        const source = fakeSource<TimeSeriesChartData>(latestTime)
        const times: Array<number> = []
        const axes = axesStateWith('x-axis-1')
        const subscription = track(timeAxisViewDriverFor(
            source, axes, timeSeriesAxisTimes(new Map(), axes), jest.fn(), (_, time) => times.push(time),
            {windowingTime: 50, cadence: true, clock}
        ))
        const send = (time: number): void =>
            source.chartDataUpdatesObservable.next(chartDataFor(new Map([['a', [datumOf(time, 1)]]]), time))
        return {times, send, subscription, axisTime: () => times[times.length - 1]}
    }

    /** Sends data every 100 ms, from a stream that runs at the rate, and gives the axis's lead at the end */
    function leadAfter(driver: ReturnType<typeof driveWith>, rate: number, seconds: number, from: number = 1000): number {
        let time = from
        for (let i = 0; i < seconds * 10; i++) {
            jest.advanceTimersByTime(100)
            time += 100 * rate
            driver.send(time)
        }
        return driver.axisTime() - time
    }

    const expectNeverBackward = (times: Array<number>): void =>
        times.forEach((time, i) => expect(time).toBeGreaterThanOrEqual(times[Math.max(0, i - 1)]))

    it.each([1 / 8, 1 / 2, 2])('moves the axis at the speed of a clock with rate %p', rate => {
        const driver = driveWith(scaledClock(rate))
        jest.advanceTimersByTime(1600)
        expect(driver.axisTime() - 1000).toBeGreaterThan(1550 * rate)
        expect(driver.axisTime() - 1000).toBeLessThanOrEqual(1600 * rate)
    })

    it('keeps the axis at the data, for a slow simulation, for as long as it runs', () => {
        const driver = driveWith(scaledClock(1 / 8))
        expect(Math.abs(leadAfter(driver, 1 / 8, 120))).toBeLessThan(15)
        expectNeverBackward(driver.times)
    })

    it('moves evenly for a fast simulation, rather than jumping with each arrival of data', () => {
        const driver = driveWith(scaledClock(2))
        leadAfter(driver, 2, 5)
        const steps = driver.times.slice(100).map((time, i) => time - driver.times[99 + i])
        expect(Math.max(...steps)).toBeLessThan(40)
        expect(Math.min(...steps)).toBeGreaterThan(25)
    })

    it('does not creep ahead of a simulation that is slower than its clock says', () => {
        // (by the clock alone, the axis would be 1,667 ms ahead after 2 minutes)
        const driver = driveWith(scaledClock(1 / 8))
        expect(leadAfter(driver, 1 / 9, 120)).toBeLessThan(40)
        expectNeverBackward(driver.times)
    })

    it('catches up with a simulation that is faster than its clock says', () => {
        const driver = driveWith(scaledClock(1 / 8))
        expect(leadAfter(driver, 1 / 4, 10)).toBeGreaterThan(-50)
        expectNeverBackward(driver.times)
    })

    it('eases back to the data after the simulation stalled, without stopping', () => {
        const driver = driveWith(scaledClock(1 / 2))
        leadAfter(driver, 1 / 2, 5)
        jest.advanceTimersByTime(4000)
        const before = driver.times.length
        // (the axis is 2,000 ms ahead of the data when it resumes)
        expect(leadAfter(driver, 1 / 2, 2, 3500)).toBeGreaterThan(500)
        expect(leadAfter(driver, 1 / 2, 15, 4500)).toBeLessThan(60)
        expectNeverBackward(driver.times)
        const steps = driver.times.slice(before).map((time, i) => time - driver.times[before - 1 + i])
        expect(steps.filter(step => step === 0).length).toBeLessThan(steps.length / 50)
    })

    it('follows a change of the rate without a jump', () => {
        const clock = scaledClock(1 / 8)
        const driver = driveWith(clock)
        jest.advanceTimersByTime(800)
        const before = driver.axisTime()
        clock.setRate(2)
        jest.advanceTimersByTime(16)
        expect(driver.axisTime() - before).toBeLessThan(40)
        jest.advanceTimersByTime(784)
        expect(driver.axisTime() - before).toBeGreaterThan(1500)
        clock.setRate(0)
        jest.advanceTimersByTime(32)
        const stopped = driver.axisTime()
        jest.advanceTimersByTime(500)
        expect(driver.axisTime()).toBe(stopped)
    })

    it('takes a clock that starts at any time, and holds still while its readings are not valid', () => {
        let reading = 5_000_000
        const driver = driveWith(() => reading)
        jest.advanceTimersByTime(100)
        expect(driver.axisTime()).toBe(1000)
        reading += 250
        jest.advanceTimersByTime(20)
        expect(driver.axisTime()).toBe(1250)
        reading = NaN
        jest.advanceTimersByTime(100)
        expect(driver.axisTime()).toBe(1250)
        // valid again: catches up with the time that passed
        reading = 5_000_300
        jest.advanceTimersByTime(20)
        expect(driver.axisTime()).toBe(1300)
        // set back: holds still, and carries on from there
        reading = 0
        jest.advanceTimersByTime(20)
        expect(driver.axisTime()).toBe(1300)
        reading = 40
        jest.advanceTimersByTime(20)
        expect(driver.axisTime()).toBe(1340)
    })

    it('starts at the data source\'s latest time after a remount, whatever the clock says', () => {
        const clock = scaledClock(1 / 8)
        const first = driveWith(clock)
        jest.advanceTimersByTime(8000)
        first.subscription.unsubscribe()
        const second = driveWith(clock, 7000)
        jest.advanceTimersByTime(160)
        expect(second.axisTime()).toBeGreaterThanOrEqual(7000)
        expect(second.axisTime()).toBeLessThanOrEqual(7020)
    })

    it('does not slow the axis down without a clock', () => {
        expect(leadAfter(driveWith(undefined), 1 / 2, 10)).toBeGreaterThan(4900)
    })
})

describe('timeAxisViewDriverFor, for outliers', () => {
    beforeEach(() => jest.useFakeTimers())

    it('advances the window to cover the newest datum in the chunk', () => {
        const source = fakeSource<OutlierChartData<readonly [number]>>()
        const updateTimingAndPlot = jest.fn()
        track(outlierDriver(source, 100, new Map(), axesStateWith('x-axis-1'), updateTimingAndPlot, jest.fn()))

        const datum = (x: number): OutlierDatum<readonly [number]> => ({datum: {x, y: 1}, bounds: [{lower: 0, upper: 1}]})
        source.chartDataUpdatesObservable.next({seriesNames: new Set(['a']), newPoints: new Map([['a', [datum(1200), datum(1500)]]])})
        jest.advanceTimersByTime(100)

        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.asTuple()).toEqual([500, 1500])
    })

    it('reports the current time even before the data reaches the end of the window', () => {
        const source = fakeSource<OutlierChartData<readonly [number]>>()
        const setCurrentTime = jest.fn()
        track(outlierDriver(source, 100, new Map(), axesStateWith('x-axis-1'), jest.fn(), setCurrentTime))

        const datum = (x: number): OutlierDatum<readonly [number]> => ({datum: {x, y: 1}, bounds: [{lower: 0, upper: 1}]})
        source.chartDataUpdatesObservable.next({seriesNames: new Set(['a']), newPoints: new Map([['a', [datum(300), datum(450)]]])})
        jest.advanceTimersByTime(100)

        expect(setCurrentTime).toHaveBeenCalledWith('x-axis-1', 450)
    })

    it("takes an axis's time from the newest datum of all the series assigned to it", () => {
        const source = fakeSource<OutlierChartData<readonly [number]>>()
        const setCurrentTime = jest.fn()
        track(outlierDriver(source, 100, new Map(), axesStateWith('x-axis-1'), jest.fn(), setCurrentTime))

        const datum = (x: number): OutlierDatum<readonly [number]> => ({datum: {x, y: 1}, bounds: [{lower: 0, upper: 1}]})
        source.chartDataUpdatesObservable.next({
            seriesNames: new Set(['a', 'b']),
            newPoints: new Map([['a', [datum(1700)]], ['b', [datum(1200)]]])
        })
        jest.advanceTimersByTime(100)

        expect(setCurrentTime.mock.calls).toEqual([['x-axis-1', 1700]])
    })

    it('advances the window on cadence ticks, and re-syncs it to the newest datum', () => {
        installRafPolyfill()
        const source = fakeSource<OutlierChartData<readonly [number]>>(1000)
        const updateTimingAndPlot = jest.fn()
        track(outlierDriver(source, 100, new Map(), axesStateWith('x-axis-1'), updateTimingAndPlot, jest.fn(), true))

        jest.advanceTimersByTime(200)
        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.end).toBeGreaterThanOrEqual(1150)

        const datum = (x: number): OutlierDatum<readonly [number]> => ({datum: {x, y: 1}, bounds: [{lower: 0, upper: 1}]})
        source.chartDataUpdatesObservable.next({seriesNames: new Set(['a']), newPoints: new Map([['a', [datum(9000)]]])})
        // the batching hands the data over, and the next frame moves the axis
        jest.advanceTimersByTime(120)
        expect(lastRanges(updateTimingAndPlot).get('x-axis-1')!.current.end).toBeGreaterThanOrEqual(9000)
    })
})

describe('ordinalViewDriverFor', () => {
    beforeEach(() => jest.useFakeTimers())

    it('reports the chart-wide current time and redraws', () => {
        const source = fakeSource<OrdinalChartData>()
        const updateTimingAndPlot = jest.fn()
        const setCurrentTime = jest.fn()
        track(ordinalViewDriverFor(source, 100, updateTimingAndPlot, setCurrentTime))

        const stats = defaultOrdinalStats()
        stats.maxDatum.time = ordinalDatumOf(750, 'a', 1)
        source.chartDataUpdatesObservable.next({
            seriesNames: new Set(['a']),
            stats,
            newPoints: new Map([['a', [ordinalDatumOf(750, 'a', 1)]]]),
        } as unknown as OrdinalChartData)
        jest.advanceTimersByTime(100)

        expect(setCurrentTime).toHaveBeenCalledWith(750)
        expect(updateTimingAndPlot).toHaveBeenCalled()
    })
})

describe('latestTimeViewDriverFor', () => {
    beforeEach(() => jest.useFakeTimers())

    it('reports the time of the latest value and redraws once per batch', () => {
        const source = fakeSource<Ordinal2DChartData>()
        const updatePlot = jest.fn()
        const setCurrentTime = jest.fn()
        track(latestTimeViewDriverFor(source, 100, updatePlot, setCurrentTime))
        const emit = (time: number) =>
            source.chartDataUpdatesObservable.next(ordinal2DChartDataOf(new Map([['row', [ordinalDatumOf(time, 'col', 1)]]])))

        emit(750)
        emit(800)
        jest.advanceTimersByTime(100)
        expect(setCurrentTime).toHaveBeenCalledTimes(1)
        expect(setCurrentTime).toHaveBeenCalledWith(800)
        expect(updatePlot).toHaveBeenCalledTimes(1)

        // (nothing new, nothing to redraw)
        jest.advanceTimersByTime(300)
        expect(updatePlot).toHaveBeenCalledTimes(1)
    })
})

describe('geoViewDriverFor', () => {
    beforeEach(() => jest.useFakeTimers())

    it('reports the time of the latest event and redraws once per batch', () => {
        const source = fakeSource<GeoChartData<{magnitude: number}>>()
        const updatePlot = jest.fn()
        const setCurrentTime = jest.fn()
        track(geoViewDriverFor(source, 100, updatePlot, setCurrentTime))

        source.chartDataUpdatesObservable.next(geoChartDataOf(new Map([
            ['seismic', [geoDatumOf('s1', 10, 20, 400, {magnitude: 2}), geoDatumOf('s2', -5, 30, 750, {magnitude: 3})]],
        ])))
        source.chartDataUpdatesObservable.next(geoChartDataOf(new Map([
            ['weather', [geoDatumOf('w1', 50, -100, 900, {magnitude: 1})]],
        ])))
        jest.advanceTimersByTime(100)

        expect(setCurrentTime).toHaveBeenLastCalledWith(900)
        expect(updatePlot).toHaveBeenCalledTimes(1)
    })

    it('does not redraw when no events arrived', () => {
        const source = fakeSource<GeoChartData<{magnitude: number}>>()
        const updatePlot = jest.fn()
        track(geoViewDriverFor(source, 100, updatePlot, jest.fn()))
        jest.advanceTimersByTime(300)
        expect(updatePlot).not.toHaveBeenCalled()
    })
})

describe('iteratesViewDriverFor', () => {
    beforeEach(() => jest.useFakeTimers())

    it('reports the current time and redraws once both axes exist', () => {
        const source = fakeSource<IterateChartData>()
        const updateRangesAndPlot = jest.fn()
        const updateCurrentTime = jest.fn()
        track(iteratesViewDriverFor(
            source, 100, axesStateWith('x-axis-1'), axesStateWith('y-axis-1'), updateRangesAndPlot, updateCurrentTime,
        ))

        source.chartDataUpdatesObservable.next({
            seriesNames: new Set(['a']),
            newPoints: new Map([['a', [{time: 42, iterateN: 0, iterateN_1: 0}]]]),
        } as unknown as IterateChartData)
        jest.advanceTimersByTime(100)

        expect(updateCurrentTime).toHaveBeenCalledWith(42)
        expect(updateRangesAndPlot).toHaveBeenCalled()
    })
})
