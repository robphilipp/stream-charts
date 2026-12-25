import {TimeSeriesDataSource, type TimeSeriesChartData} from "stream-charts";
import {initialRateData, rateDataObservable, ratesFor, TOP_RATE} from "./waveRateData";

const ROWS = 32
const names = Array.from({length: ROWS}, (_, row) => `HC ${row + 1}`)

describe('the firing rates', () => {
    const times = Array.from({length: 400}, (_, bin) => bin * 25)
    const highest = (values: Array<number>): number => values.reduce((a, b) => Math.max(a, b))
    const lowest = (values: Array<number>): number => values.reduce((a, b) => Math.min(a, b))

    it('use most of the colors, and stay within them', () => {
        const rates = times.flatMap(start => ratesFor(ROWS, start, start + 25))
        expect(lowest(rates)).toBeGreaterThanOrEqual(0)
        expect(lowest(rates)).toBeLessThan(0.1 * TOP_RATE)
        expect(highest(rates)).toBeLessThanOrEqual(TOP_RATE)
        expect(highest(rates)).toBeGreaterThan(0.9 * TOP_RATE)
    })

    it('change smoothly, from bin to bin and from row to row', () => {
        const bins = times.map(start => ratesFor(ROWS, start, start + 25))
        const steps = bins.flatMap((rates, bin) => rates.flatMap((rate, row) => [
            ...(bin > 0 ? [Math.abs(rate - bins[bin - 1][row])] : []),
            ...(row > 0 ? [Math.abs(rate - rates[row - 1])] : []),
        ]))
        expect(highest(steps)).toBeLessThan(0.2 * TOP_RATE)
    })

    it('are the mean over the bin, however long it is', () => {
        const long = ratesFor(ROWS, 1000, 1200)
        const short = Array.from({length: 8}, (_, i) => ratesFor(ROWS, 1000 + 25 * i, 1025 + 25 * i))
        long.forEach((rate, row) =>
            expect(rate).toBeCloseTo(short.reduce((sum, rates) => sum + rates[row], 0) / short.length)
        )
    })

    it('flatten out in bins that are longer than the waves', () => {
        const spread = (binSize: number): number => {
            const rates = Array.from({length: Math.floor(20_000 / binSize)}, (_, i) =>
                ratesFor(ROWS, i * binSize, (i + 1) * binSize)).flat()
            return highest(rates) - lowest(rates)
        }
        expect(spread(4000)).toBeLessThan(0.5 * spread(25))
    })
})

describe('the initial rates', () => {
    it('are one for each time bin, at the end of the bin', () => {
        const data = initialRateData(names, 50, 200)
        expect(data.map(series => series.name)).toEqual(names)
        data.forEach(series => expect(Array.from(series.data).map(datum => datum.x)).toEqual([50, 100, 150, 200]))
    })

    it('span whole bins', () => {
        const [series] = initialRateData(['HC 1'], 75, 200)
        expect(Array.from(series.data).map(datum => datum.x)).toEqual([75, 150, 225])
    })
})

describe('streamed firing rates', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    // the times of each update's bins, for data that starts at 100 ms
    function updatesFor(updatePeriod: number, binSize: number, duration: number): Array<Array<number>> {
        const updates: Array<Array<number>> = []
        const subscription = rateDataObservable(initialRateData(['HC 1'], 50, 100), updatePeriod, binSize)
            .subscribe(data => updates.push(data.newPoints.get('HC 1')!.map(datum => datum.x)))
        jest.advanceTimersByTime(duration)
        subscription.unsubscribe()
        return updates
    }

    it('carry on from the latest data, with a value for every series in each update', () => {
        const emitted: Array<TimeSeriesChartData> = []
        const subscription = rateDataObservable(initialRateData(names, 50, 200), 50, 50).subscribe(data => emitted.push(data))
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

    it('hand over several bins at once when the bins are shorter than the updates', () => {
        expect(updatesFor(100, 25, 200)).toEqual([[125, 150, 175, 200], [225, 250, 275, 300]])
    })

    it('hand over a bin only once it has ended when the bins are longer than the updates', () => {
        expect(updatesFor(25, 100, 225)).toEqual([[200], [300]])
        // (nor do the updates have to line up with the bins)
        expect(updatesFor(40, 100, 320)).toEqual([[200], [300], [400]])
    })

    it('hand over every bin when the updates are late', () => {
        const times: Array<number> = []
        const subscription = rateDataObservable(initialRateData(['HC 1'], 50, 50), 50, 50)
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
            initialData: initialRateData(['HC 1'], 50, 100),
            generator: series => rateDataObservable(series, 50, 50),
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
