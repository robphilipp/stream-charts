import type {Ordinal2DChartData} from "stream-charts";
import {COLUMNS, initialWaveData, ROWS, waveAt, waveDataObservable} from "./waveData";

const places = Array.from({length: 21}, (_, i) => i / 20)
const times = Array.from({length: 200}, (_, i) => i * 157)

describe('the waves', () => {
    it('stay between -1 and 1, and make use of most of that', () => {
        const heights = times.flatMap(time => places.flatMap(x => places.map(y => waveAt(x, y, time))))
        const highest = heights.reduce((max, height) => Math.max(max, height))
        const lowest = heights.reduce((min, height) => Math.min(min, height))
        expect(highest).toBeLessThanOrEqual(1)
        expect(lowest).toBeGreaterThanOrEqual(-1)
        expect(highest).toBeGreaterThan(0.8)
        expect(lowest).toBeLessThan(-0.8)
    })

    it('move smoothly', () => {
        times.forEach(time => places.forEach(place => {
            // from one update to the next, and from one cell to the next
            expect(Math.abs(waveAt(place, 0.3, time + 25) - waveAt(place, 0.3, time))).toBeLessThan(0.1)
            expect(Math.abs(waveAt(place + 1 / 75, 0.3, time) - waveAt(place, 0.3, time))).toBeLessThan(0.3)
        }))
    })

    it('start with a value for each of the 75 columns in each of the 50 rows', () => {
        const series = initialWaveData(ROWS, COLUMNS)
        expect(series).toHaveLength(50)
        series.forEach(({data}) => expect(Array.from(data).map(({ordinal}) => ordinal)).toEqual(COLUMNS))
    })

    describe('as a stream', () => {
        beforeEach(() => jest.useFakeTimers())
        afterEach(() => jest.useRealTimers())

        it('update every cell, carrying on from the latest data', () => {
            const series = initialWaveData(['row 1', 'row 2'], ['col 1', 'col 2'])
            series.forEach(({data}) => data.push({time: 1000, ordinal: 'col 1', value: 0}))
            const emitted: Array<Ordinal2DChartData> = []
            const subscription = waveDataObservable(series, ['col 1', 'col 2'], 25).subscribe(data => emitted.push(data))
            jest.advanceTimersByTime(50)
            subscription.unsubscribe()

            expect(emitted.map(({maxTime}) => maxTime)).toEqual([1025, 1050])
            expect(emitted[1].newPoints.get('row 2')).toEqual([
                {time: 1050, ordinal: 'col 1', value: waveAt(0.25, 0.75, 1050)},
                {time: 1050, ordinal: 'col 2', value: waveAt(0.75, 0.75, 1050)},
            ])
        })
    })
})
