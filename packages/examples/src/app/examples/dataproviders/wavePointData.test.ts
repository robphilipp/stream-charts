import {type Continuous2DChartData} from "stream-charts";
import {initialPointData, pointDataObservable, pointsBetween, SENSORS, X_DOMAIN, Y_DOMAIN} from "./wavePointData";
import {waveAt} from "./waveData";

const all = (points: ReturnType<typeof pointsBetween>) => Array.from(points.values()).flat()

describe('the sensors\' points', () => {
    it('are on the surface, in time order, from every sensor', () => {
        const points = pointsBetween(SENSORS, 100, 200)
        expect(Array.from(points.keys())).toEqual(SENSORS)
        points.forEach(ones => {
            expect(ones.length).toBeGreaterThan(0)
            ones.forEach(({x, y, time}, i) => {
                expect(x).toBeGreaterThanOrEqual(X_DOMAIN[0])
                expect(x).toBeLessThanOrEqual(X_DOMAIN[1])
                expect(y).toBeGreaterThanOrEqual(Y_DOMAIN[0])
                expect(y).toBeLessThanOrEqual(Y_DOMAIN[1])
                expect(time).toBeGreaterThan(i > 0 ? ones[i - 1].time : 100)
                expect(time).toBeLessThanOrEqual(200)
            })
        })
    })

    it('measure the waves, with small errors', () => {
        const errors = all(pointsBetween(SENSORS, 0, 200)).map(({x, y, time, value}) =>
            value - waveAt(x / X_DOMAIN[1], 1 - y / Y_DOMAIN[1], time))
        const mean = errors.reduce((sum, error) => sum + error, 0) / errors.length
        expect(Math.abs(mean)).toBeLessThan(0.02)
        expect(Math.max(...errors.map(Math.abs))).toBeLessThan(0.7)
    })

    it('are mostly on the crests', () => {
        const values = all(pointsBetween(SENSORS, 0, 500)).map(({value}) => value)
        expect(values.filter(value => value > 0.2).length).toBeGreaterThan(1.3 * values.filter(value => value < -0.2).length)
    })

    it('don\'t pile up when an update is very late', () => {
        const points = all(pointsBetween(SENSORS, 0, 60_000))
        expect(points.every(({time}) => time >= 59_000)).toBe(true)
    })
})

describe('streamed points', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    it('carry on from the latest ones', () => {
        const updates: Array<Continuous2DChartData> = []
        const initial = initialPointData(SENSORS)
        expect(initial.map(({name}) => name)).toEqual(SENSORS)
        const subscription = pointDataObservable(initial, 50).subscribe(data => updates.push(data))
        jest.advanceTimersByTime(100)
        subscription.unsubscribe()

        expect(updates).toHaveLength(2)
        const times = updates.map(({newPoints}) => all(newPoints).map(({time}) => time))
        expect(Math.min(...times[0])).toBeGreaterThan(-1)
        expect(Math.max(...times[0])).toBeLessThanOrEqual(50)
        expect(Math.min(...times[1])).toBeGreaterThan(Math.max(...times[0]))
    })
})
