import {TimeSeriesDataSource, type TimeSeriesChartData} from "stream-charts";
import {initialRateData, rateAt, rateDataObservable, readingsBetween, TOP_RATE} from "./waveRateData";

const ROWS = 32
const names = Array.from({length: ROWS}, (_, row) => `HC ${row + 1}`)

describe('the firing rates', () => {
    const times = Array.from({length: 400}, (_, i) => i * 25)
    const highest = (values: Array<number>): number => values.reduce((a, b) => Math.max(a, b))
    const lowest = (values: Array<number>): number => values.reduce((a, b) => Math.min(a, b))
    const rates = times.map(time => names.map((_, row) => rateAt(row, ROWS, time)))

    it('use most of the colors, and stay within them', () => {
        expect(lowest(rates.flat())).toBeGreaterThanOrEqual(0)
        expect(lowest(rates.flat())).toBeLessThan(0.1 * TOP_RATE)
        expect(highest(rates.flat())).toBeLessThanOrEqual(TOP_RATE)
        expect(highest(rates.flat())).toBeGreaterThan(0.9 * TOP_RATE)
    })

    it('change smoothly over time, and from row to row', () => {
        const steps = rates.flatMap((row, i) => row.flatMap((rate, r) => [
            ...(i > 0 ? [Math.abs(rate - rates[i - 1][r])] : []),
            ...(r > 0 ? [Math.abs(rate - row[r - 1])] : []),
        ]))
        expect(highest(steps)).toBeLessThan(0.2 * TOP_RATE)
    })
})

describe('the readings', () => {
    it('are in time order, close to the rates, and never negative', () => {
        readingsBetween(ROWS, 0, 2000).forEach((readings, row) => {
            readings.slice(1).forEach(({x}, i) => expect(x).toBeGreaterThan(readings[i].x))
            readings.forEach(({x, y}) => {
                expect(y).toBeGreaterThanOrEqual(0)
                expect(Math.abs(y - rateAt(row, ROWS, x))).toBeLessThan(20)
            })
        })
    })

    it('are there for every 25 ms, except when a probe has lost contact for a while', () => {
        const bins = readingsBetween(ROWS, 0, 20_000).map(readings => new Set(readings.map(({x}) => Math.floor(x / 25))).size)
        const missing = 1 - bins.reduce((a, b) => a + b) / (ROWS * 800)
        expect(missing).toBeGreaterThan(0.005)
        expect(missing).toBeLessThan(0.08)
    })

    it('start at time 0, with a series for each neuron', () => {
        const data = initialRateData(names, 200)
        expect(data.map(({name}) => name)).toEqual(names)
        data.forEach(series => Array.from(series.data).forEach(({x}) => {
            expect(x).toBeGreaterThan(0)
            expect(x).toBeLessThanOrEqual(200)
        }))
    })
})

describe('the streamed readings', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    it('carry on from the latest data, with the readings since the previous update', () => {
        const initial = initialRateData(names, 200)
        initial[0].data.push({x: 200, y: 1})
        const emitted: Array<TimeSeriesChartData> = []
        const subscription = rateDataObservable(initial, 50).subscribe(data => emitted.push(data))
        jest.advanceTimersByTime(100)
        subscription.unsubscribe()

        expect(emitted.map(({maxTime}) => maxTime)).toEqual([250, 300])
        emitted.forEach(({newPoints, maxTimes, maxTime}) => {
            expect(Array.from(newPoints.keys())).toEqual(names)
            expect(Array.from(newPoints.values()).filter(points => points.length === 5).length).toBeGreaterThan(20)
            newPoints.forEach((points, name) => {
                expect(maxTimes.get(name)).toBe(maxTime)
                Array.from(points).forEach(({x}) => {
                    expect(x).toBeGreaterThan(maxTime - 50)
                    expect(x).toBeLessThanOrEqual(maxTime)
                })
            })
        })
    })

    it('carry on after a pause, without a gap for the time spent paused', () => {
        const dataSource = new TimeSeriesDataSource({
            initialData: initialRateData(names, 100),
            generator: series => rateDataObservable(series, 50),
        })
        dataSource.start()
        jest.advanceTimersByTime(100)
        dataSource.stop()
        jest.advanceTimersByTime(10_000)
        dataSource.start()
        jest.advanceTimersByTime(100)
        dataSource.stop()

        expect(dataSource.latestTime()).toBeGreaterThan(280)
        expect(dataSource.latestTime()).toBeLessThanOrEqual(300)
    })
})
