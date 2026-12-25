import {TimeSeriesDataSource, type TimeSeriesChartData} from "stream-charts";
import {initialRateData, MAX_RATE, rateDataObservable, rateFor} from "./randomRateData";

const names = Array.from({length: 32}, (_, row) => `HC ${row + 1}`)

describe('firing rates', () => {
    it('peak at a bump that travels around the rows, over a low background', () => {
        const peakAt = (time: number): number => {
            const rates = names.map((_, row) => rateFor(row, names.length, time))
            rates.forEach(rate => {
                expect(rate).toBeGreaterThanOrEqual(0)
                expect(rate).toBeLessThanOrEqual(MAX_RATE)
            })
            return rates.indexOf(Math.max(...rates))
        }
        // (the background is random, so the peak can be a row off)
        expect(Math.abs(peakAt(1000) - 8)).toBeLessThanOrEqual(1)
        expect(Math.abs(peakAt(2000) - 16)).toBeLessThanOrEqual(1)
        // a full turn later, it's back
        expect(Math.abs(peakAt(5000) - 8)).toBeLessThanOrEqual(1)
    })

    it('wrap around from the last row to the first', () => {
        // the bump is at the first row, so the last row, next to it, is active, and the middle row isn't
        expect(rateFor(31, 32, 0)).toBeGreaterThan(20)
        expect(rateFor(16, 32, 0)).toBeLessThan(5)
    })

    it('start out with one for each time bin, at the end of the bin', () => {
        const data = initialRateData(names, 50, 4)
        expect(data.map(series => series.name)).toEqual(names)
        data.forEach(series => expect(Array.from(series.data).map(datum => datum.x)).toEqual([50, 100, 150, 200]))
    })
})

describe('streamed firing rates', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    it('carry on from the latest data, with a value for every series in each update', () => {
        const emitted: Array<TimeSeriesChartData> = []
        const subscription = rateDataObservable(initialRateData(names, 50, 4), 50).subscribe(data => emitted.push(data))
        jest.advanceTimersByTime(100)
        subscription.unsubscribe()

        expect(emitted.map(data => data.maxTime)).toEqual([250, 300])
        emitted.forEach(data => {
            expect(data.newPoints.size).toBe(names.length)
            data.newPoints.forEach((points, name) => {
                expect(Array.from(points).map(datum => datum.x)).toEqual([data.maxTime])
                expect(data.maxTimes.get(name)).toBe(data.maxTime)
            })
        })
    })

    it('hand over every bin when the updates are late', () => {
        const times: Array<number> = []
        const subscription = rateDataObservable(initialRateData(['HC 1'], 50, 1), 50)
            .subscribe(data => times.push(...data.newPoints.get('HC 1')!.map(datum => datum.x)))
        // (the clock moves on, but the timer doesn't fire until later)
        const now = jest.spyOn(performance, 'now').mockReturnValue(performance.now() + 220)
        jest.advanceTimersByTime(50)
        now.mockRestore()
        subscription.unsubscribe()
        expect(times).toEqual([100, 150, 200, 250])
    })

    it('carry on after a pause, without a gap for the time spent paused', () => {
        const dataSource = new TimeSeriesDataSource({
            initialData: initialRateData(['HC 1'], 50, 2),
            generator: series => rateDataObservable(series, 50),
        })
        dataSource.start()
        jest.advanceTimersByTime(100)
        dataSource.stop()
        jest.advanceTimersByTime(10_000)
        dataSource.start()
        jest.advanceTimersByTime(100)
        dataSource.stop()

        expect(Array.from(dataSource.series.get('HC 1')!.data).map(datum => datum.x)).toEqual([50, 100, 150, 200, 250, 300])
    })
})
