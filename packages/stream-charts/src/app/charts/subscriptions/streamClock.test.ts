import {scaledClock} from "./streamClock";

describe('scaledClock', () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    it('runs at its rate', () => {
        const clock = scaledClock(1 / 8)
        const start = performance.now()
        expect(clock(start + 8000) - clock(start)).toBeCloseTo(1000)
    })

    it('carries on from its current time when its rate changes', () => {
        const clock = scaledClock(1 / 8)
        const start = clock(performance.now())
        jest.advanceTimersByTime(800)
        clock.setRate(2)
        expect(clock(performance.now()) - start).toBeCloseTo(100)
        jest.advanceTimersByTime(100)
        expect(clock(performance.now()) - start).toBeCloseTo(300)
        clock.setRate(0)
        jest.advanceTimersByTime(1000)
        expect(clock(performance.now()) - start).toBeCloseTo(300)
    })

    it.each([-1, NaN, Infinity])('rejects the rate %p, and keeps the one it has', rate => {
        expect(() => scaledClock(rate)).toThrow(RangeError)
        const clock = scaledClock(2)
        const start = clock(performance.now())
        expect(() => clock.setRate(rate)).toThrow(RangeError)
        jest.advanceTimersByTime(100)
        expect(clock(performance.now()) - start).toBeCloseTo(200)
    })
})
