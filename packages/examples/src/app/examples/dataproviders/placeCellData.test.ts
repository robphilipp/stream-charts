import {TimeSeriesDataSource, type TimeSeriesChartData} from "stream-charts";
import {activityAt, expectedRates, initialRateData, rateDataObservable, ratesFor} from "./placeCellData";

const ROWS = 32
const names = Array.from({length: ROWS}, (_, row) => `HC ${row + 1}`)

const peakRow = (start: number, end: number): number => {
    const rates = expectedRates(ROWS, start, end)
    return rates.indexOf(Math.max(...rates))
}

describe('the place cells', () => {
    it('follow the rat along the track, and back', () => {
        // (over a whole theta cycle, the activity is centered on the rat)
        expect(Math.abs(peakRow(1500, 1625) - 16)).toBeLessThanOrEqual(1)
        expect(peakRow(500, 625)).toBeLessThan(peakRow(2500, 2625))
        expect(peakRow(4500, 4625)).toBeGreaterThan(peakRow(6500, 6625))
        // the next lap is the same
        expect(expectedRates(ROWS, 9500, 9525)).toEqual(expectedRates(ROWS, 1500, 1525))
    })

    it('sweep from behind the rat to ahead of it in each theta cycle', () => {
        const behind = activityAt(1500 + 25).place
        const ahead = activityAt(1500 + 100).place
        const rat = 1562 / 3000
        expect(behind).toBeLessThan(rat)
        expect(ahead).toBeGreaterThan(rat)
    })

    it('replay the run backwards while the rat rests, and are otherwise quiet', () => {
        // after the way there, the replay goes from the end of the track to its start...
        expect(peakRow(3250, 3275)).toBeGreaterThan(24)
        expect(peakRow(3425, 3450)).toBeLessThan(8)
        // ...and after the way back, the other way around
        expect(peakRow(7250, 7275)).toBeLessThan(8)
        expect(peakRow(7425, 7450)).toBeGreaterThan(24)
        expect(Math.max(...expectedRates(ROWS, 3100, 3200))).toBeLessThan(2)
    })

    it('show the replays only in short bins', () => {
        const highest = (start: number, binSize: number): number => Math.max(...expectedRates(ROWS, start, start + binSize))
        expect(highest(3325, 25)).toBeGreaterThan(25)
        expect(highest(3250, 250)).toBeLessThan(6)
    })

    it('have noisier rates in shorter bins, around the same mean', () => {
        const spread = (binSize: number): [mean: number, deviation: number] => {
            // (in the quiet between the replays, where only the background is left)
            const rates = Array.from({length: 100}, () => ratesFor(ROWS, 3100, 3100 + binSize)).flat()
            const mean = rates.reduce((sum, rate) => sum + rate, 0) / rates.length
            return [mean, Math.sqrt(rates.reduce((sum, rate) => sum + (rate - mean) ** 2, 0) / rates.length)]
        }
        const [shortMean, shortDeviation] = spread(10)
        const [longMean, longDeviation] = spread(100)
        expect(Math.abs(shortMean - 1)).toBeLessThan(0.25)
        expect(Math.abs(longMean - 1)).toBeLessThan(0.25)
        expect(shortDeviation).toBeGreaterThan(2 * longDeviation)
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
