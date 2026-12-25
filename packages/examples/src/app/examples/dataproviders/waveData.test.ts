import type {Ordinal2DChartData} from "stream-charts";
import {COLUMNS, heightsBetween, initialWaveData, isConnected, READING_MS, readingTimes, ROWS, waveAt, waveDataObservable} from "./waveData";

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
})

describe('the sensors', () => {
    it('are read once in each interval, however the time is cut up', () => {
        const all = readingTimes(7, READING_MS, 0, 200)
        expect(all).toHaveLength(10)
        const pieces = [0, 13, 13.5, 80, 141, 200]
        expect(pieces.slice(1).flatMap((end, i) => readingTimes(7, READING_MS, pieces[i], end))).toEqual(all)
    })

    it('are connected most of the time, but not always', () => {
        const states = Array.from({length: 200}, (_, sensor) => Array.from({length: 100}, (_, i) => isConnected(sensor, i * 100, 600, 0.05))).flat()
        const down = states.filter(connected => !connected).length / states.length
        expect(down).toBeGreaterThan(0.02)
        expect(down).toBeLessThan(0.08)
    })

    it('read the height of the waves in (almost) each of the 75 columns of the 50 rows', () => {
        const series = initialWaveData(ROWS, COLUMNS, 25)
        expect(series.map(({name}) => name)).toEqual(ROWS)
        const cells = series.map(({data}) => new Set(Array.from(data).map(({ordinal}) => ordinal)).size).reduce((a, b) => a + b)
        expect(cells).toBeGreaterThan(0.95 * 3750)
        expect(cells).toBeLessThan(3750)
        series.forEach(({data}, row) => {
            const points = Array.from(data)
            points.slice(1).forEach(({time}, i) => expect(time).toBeGreaterThanOrEqual(points[i].time))
            points.forEach(({time, ordinal, value}) => {
                const x = (COLUMNS.indexOf(ordinal) + 0.5) / 75
                expect(Math.abs(value - waveAt(x, (row + 0.5) / 50, time))).toBeLessThan(0.3)
            })
        })
    })

    it('leave out most of the readings of an update that is very late', () => {
        const readings = heightsBetween(['row 1'], ['col 1'], 0, 100_000).get('row 1')!
        expect(readings.length).toBeLessThanOrEqual(50)
        readings.forEach(({time}) => expect(time).toBeGreaterThan(99_000))
    })

    describe('as a stream', () => {
        beforeEach(() => jest.useFakeTimers())
        afterEach(() => jest.useRealTimers())

        it('carry on from the latest data, with the readings since the previous update', () => {
            const series = initialWaveData(['row 1', 'row 2'], COLUMNS, 25)
            series[1].data.push({time: 1000, ordinal: 'col 1', value: 0})
            const emitted: Array<Ordinal2DChartData> = []
            const subscription = waveDataObservable(series, COLUMNS, 25).subscribe(data => emitted.push(data))
            jest.advanceTimersByTime(50)
            subscription.unsubscribe()

            expect(emitted).toHaveLength(2)
            emitted.forEach(({newPoints}, i) => newPoints.forEach(points => {
                expect(points.length).toBeGreaterThan(0)
                points.forEach(({time}) => {
                    expect(time).toBeGreaterThan(1000 + 25 * i)
                    expect(time).toBeLessThanOrEqual(1025 + 25 * i)
                })
            }))
        })
    })
})
