import * as d3 from "d3";
import {type AutoScale, autoScaledDomainAt, clampedDomain, extentOf, extentWith, grownDomain, noTightening, sameAutoScale, visibleExtent} from "./autoScale";

const linear = d3.scaleLinear()
const noLimits = {min: -Infinity, max: Infinity, padding: 0}

describe('clampedDomain', () => {
    it('leaves a domain within the limits as it is', () => {
        expect(clampedDomain([0, 100], -10, 200)).toEqual([0, 100])
    })

    it('clamps a domain that reaches past the limits', () => {
        expect(clampedDomain([0, 1000], 10, 800)).toEqual([10, 800])
    })

    it('collapses a domain that lies entirely beyond a limit onto it', () => {
        expect(clampedDomain([900, 1000], 0, 800)).toEqual([800, 800])
    })
})

describe('sameAutoScale', () => {
    const settings = {domain: [0, 100] as [number, number], min: 0, max: 200, padding: 0.05}

    it('compares the settings by value', () => {
        expect(sameAutoScale(settings, {...settings, domain: [0, 100]})).toBe(true)
        expect(sameAutoScale(settings, {...settings, domain: [0, 110]})).toBe(false)
        expect(sameAutoScale(settings, {...settings, max: 150})).toBe(false)
        expect(sameAutoScale(settings, {...settings, padding: 0})).toBe(false)
    })

    it("doesn't compare when they tighten, so that changing it doesn't restart the axis", () => {
        const settings = {domain: [0, 1] as [number, number], ...noLimits}
        expect(sameAutoScale(settings, {...settings, tightenDelay: 100})).toBe(true)
    })

    it('treats undefined as "not auto-scaling"', () => {
        expect(sameAutoScale(undefined, undefined)).toBe(true)
        expect(sameAutoScale(settings, undefined)).toBe(false)
        expect(sameAutoScale(undefined, settings)).toBe(false)
    })
})

describe('grownDomain', () => {
    it("leaves the domain as it is when there's no data", () => {
        expect(grownDomain([0, 100], undefined, noLimits, linear)).toEqual([0, 100])
    })

    it('leaves the domain as it is when the data is within it', () => {
        expect(grownDomain([0, 100], [10, 90], {...noLimits, padding: 0.05}, linear)).toEqual([0, 100])
    })

    it('grows the domain to fit data beyond it, on either side', () => {
        expect(grownDomain([0, 100], [10, 150], noLimits, linear)).toEqual([0, 150])
        expect(grownDomain([0, 100], [-20, 90], noLimits, linear)).toEqual([-20, 100])
        expect(grownDomain([0, 100], [-20, 150], noLimits, linear)).toEqual([-20, 150])
    })

    it("doesn't grow past the limits", () => {
        expect(grownDomain([0, 100], [-50, 150], {min: -10, max: 120, padding: 0}, linear)).toEqual([-10, 120])
        // nor does the padding take it past them (the data is clear of the bottom's padding)
        expect(grownDomain([0, 100], [20, 119], {min: -10, max: 120, padding: 0.1}, linear)).toEqual([0, 120])
    })

    it('never shrinks a side, should the domain already be past a limit', () => {
        expect(grownDomain([0, 100], [10, 150], {...noLimits, max: 80}, linear)).toEqual([0, 100])
    })

    it('leaves padding beyond the extreme, on the growing side only', () => {
        // grown to [0, 150], then extended so that 150 sits 10% of the axis' length below the top
        const [min, max] = grownDomain([0, 100], [50, 150], {...noLimits, padding: 0.1}, linear)
        expect(min).toBe(0)
        expect((max - 150) / (max - min)).toBeCloseTo(0.1)
    })

    it('grows when the data reaches into the padding, not only past the edge', () => {
        // 96 is within the domain, but within its top 5%: the domain grows so 96 sits 5% from the top
        const [min, max] = grownDomain([0, 100], [10, 96], {...noLimits, padding: 0.05}, linear)
        expect(min).toBe(0)
        expect(max).toBeGreaterThan(100)
        expect((max - 96) / (max - min)).toBeCloseTo(0.05)
        // and data clear of the padding leaves the domain as it is
        expect(grownDomain([0, 100], [10, 94], {...noLimits, padding: 0.05}, linear)).toEqual([0, 100])
    })

    it("settles: growing again for the same data doesn't change the domain", () => {
        const settings = {...noLimits, padding: 0.05}
        const once = grownDomain([0, 100], [-30, 140], settings, linear)
        expect(grownDomain(once, [-30, 140], settings, linear)).toEqual(once)
        const log = d3.scaleLog()
        const onceLog = grownDomain([10, 100], [5, 900], settings, log)
        expect(grownDomain(onceLog, [5, 900], settings, log)).toEqual(onceLog)
    })

    it("can't grow into the padding past a limit, and then leaves the domain as it is", () => {
        // the domain is already at the limit (100), so data in its padding can't grow it
        expect(grownDomain([0, 100], [10, 99], {min: -Infinity, max: 100, padding: 0.05}, linear)).toEqual([0, 100])
    })

    it('leaves the same padding on both sides when both grow', () => {
        const [min, max] = grownDomain([0, 100], [-50, 150], {...noLimits, padding: 0.1}, linear)
        expect((-50 - min) / (max - min)).toBeCloseTo(0.1)
        expect((max - 150) / (max - min)).toBeCloseTo(0.1)
    })

    it('pads in the scale\'s own space (e.g. logarithmically)', () => {
        const log = d3.scaleLog()
        // (the data is clear of the bottom's padding, so only the top grows)
        const [min, max] = grownDomain([10, 100], [20, 1000], {...noLimits, padding: 0.1}, log)
        expect(min).toBe(10)
        // 1000 sits 10% of the axis' (logarithmic) length below the top
        expect((Math.log(max) - Math.log(1000)) / (Math.log(max) - Math.log(min))).toBeCloseTo(0.1)
    })
})

describe('extentWith', () => {
    it('starts an extent', () => {
        expect(extentWith(undefined, 5)).toEqual([5, 5])
    })

    it('extends an extent to include a value', () => {
        expect(extentWith([0, 10], 15)).toEqual([0, 15])
        expect(extentWith([0, 10], -5)).toEqual([-5, 10])
        expect(extentWith([0, 10], 5)).toEqual([0, 10])
    })
})

describe('visibleExtent', () => {
    const points = (...xys: Array<[number, number]>) => xys.map(([x, y]) => ({x, y}))

    it('covers the points within the window', () => {
        const data = points([0, 50], [10, 20], [20, 80], [30, 60], [40, 999])
        expect(visibleExtent(data, [10, 30], linear, false)).toEqual([20, 80])
    })

    it("is undefined when there's nothing in the window", () => {
        expect(visibleExtent(points([0, 50], [10, 20]), [20, 30], linear, false)).toBeUndefined()
        expect(visibleExtent([], [0, 10], linear, true)).toBeUndefined()
    })

    it("includes the line's height where it crosses the window's edges", () => {
        // the line from (0, 0) up to (20, 100) crosses the left edge (x = 10) at 50; the line from
        // (30, 60) down to (50, -40) crosses the right edge (x = 40) at 10
        const data = points([0, 0], [20, 100], [30, 60], [50, -40])
        expect(visibleExtent(data, [10, 40], linear, true)).toEqual([10, 100])
        // without a line, just the points
        expect(visibleExtent(data, [10, 40], linear, false)).toEqual([60, 100])
    })

    it('includes a line that passes straight across the window, with no point within it', () => {
        // from (0, 0) to (100, 100): at x = 40 it's at 40, and at x = 60 it's at 60
        const data = points([0, 0], [100, 100])
        expect(visibleExtent(data, [40, 60], linear, true)).toEqual([40, 60])
    })

    it("skips values the scale can't show, e.g. values <= 0 on a log scale", () => {
        const log = d3.scaleLog()
        const data = points([0, 10], [10, -5], [20, 0], [30, 100])
        expect(visibleExtent(data, [0, 30], log, false)).toEqual([10, 100])
    })

    it('calculates the crossings in the scale\'s own space', () => {
        // on a log scale, the straight (on-screen) line from 1 to 100 is at 10 halfway across
        const data = points([0, 1], [100, 100])
        const [min] = visibleExtent(data, [50, 100], d3.scaleLog(), true)!
        expect(min).toBeCloseTo(10)
    })

    it('covers every value of a point, and each value\'s line, when a point has several', () => {
        // each point has a value, and a band around it: [value, lower, upper]
        type Banded = { t: number, values: Array<number> }
        const data: Array<Banded> = [
            {t: 0, values: [50, 0, 100]},
            {t: 20, values: [50, 40, 60]},
            {t: 30, values: [55, 45, 65]},
        ]
        const extent = visibleExtent(data, [10, 30], linear, true, point => point.t, point => point.values)
        // within the window: 40..65; the lower bound's line crosses the left edge (x = 10) at 20,
        // and the upper bound's at 80
        expect(extent).toEqual([20, 80])
    })
})

describe('extentOf', () => {
    it('covers the values', () => {
        expect(extentOf([3, -1, 7, 2], linear)).toEqual([-1, 7])
    })

    it("skips the values the scale can't show", () => {
        expect(extentOf([NaN, 5, Infinity], linear)).toEqual([5, 5])
        expect(extentOf([0, -3, 10, 100], d3.scaleLog())).toEqual([10, 100])
    })

    it("is undefined when there's nothing to show", () => {
        expect(extentOf([], linear)).toBeUndefined()
        expect(extentOf([NaN], linear)).toBeUndefined()
    })
})

describe('autoScaledDomainAt', () => {
    type Domain = [min: number, max: number]
    const FRAME = 16
    const settings: AutoScale = {domain: [0, 10], min: -Infinity, max: Infinity, padding: 0, tightenDelay: 1000}
    const padded: AutoScale = {...settings, padding: 0.05}

    // runs the frames from one time to another, and returns the domain at each of them
    const axis = (domain: Domain, autoScale: AutoScale = settings, scale: d3.ScaleContinuousNumeric<number, number> = linear) => {
        let tightening = noTightening(0)
        let time = 0
        return (duration: number, extentAt: (time: number) => Domain | undefined, frame = FRAME): Array<Domain> => {
            const domains: Array<Domain> = []
            for (const end = time + duration; time < end; time += frame) {
                const next = autoScaledDomainAt(domain, extentAt(time), autoScale, scale, tightening, time)
                domain = next.domain
                tightening = next.tightening
                domains.push(domain)
            }
            return domains
        }
    }
    const last = (domains: Array<Domain>): Domain => domains[domains.length - 1]

    it('only grows without a delay to tighten after', () => {
        const run = axis([0, 100], {...settings, tightenDelay: undefined})
        expect(last(run(10_000, () => [2, 5]))).toEqual([0, 100])
        expect(last(run(FRAME, () => [2, 190]))[1]).toBe(190)
    })

    it('waits, and then eases back to its start, without overshooting', () => {
        const run = axis([-50, 100])
        expect(last(run(1000, () => [2, 5]))).toEqual([-50, 100])
        const domains = run(1500, () => [2, 5])
        expect(last(domains)).toEqual([0, 10])
        domains.slice(1).forEach(([min, max], i) => {
            expect(min).toBeGreaterThanOrEqual(domains[i][0])
            expect(max).toBeLessThanOrEqual(domains[i][1])
        })
        // (smoothly: there are plenty of steps along the way)
        expect(new Set(domains.map(([, max]) => max)).size).toBeGreaterThan(20)
    })

    it('stops where the axis would be had it grown to fit the data, and stays there', () => {
        const run = axis([0, 1000], padded)
        const domains = run(4000, () => [2, 95])
        expect(last(domains)[0]).toBeCloseTo(last(axis([0, 10], padded)(200, () => [2, 95]))[0], 6)
        expect(last(domains)[1]).toBeCloseTo(last(axis([0, 10], padded)(200, () => [2, 95]))[1], 6)
        expect(new Set(run(5000, () => [2, 95]).map(domain => domain.join()))).toEqual(new Set([last(domains).join()]))
    })

    it('tightens one side while the data needs the other', () => {
        const [min, max] = last(axis([-100, 100], padded)(4000, () => [2, 85]))
        expect(max).toBe(100)
        expect(min).toBeGreaterThan(-6)
        expect(min).toBeLessThanOrEqual(0)
    })

    it('takes the other side along when it would be left with room to spare', () => {
        // (at first, there's only 5% to spare below the data's start)
        const run = axis([-50, 950])
        expect(last(run(1000, () => [2, 5]))).toEqual([-50, 950])
        expect(last(run(1900, () => [2, 5]))).toEqual([0, 10])
    })

    it("doesn't tighten for a little spare room", () => {
        expect(last(axis([0, 100])(5000, () => [2, 87]))).toEqual([0, 100])
    })

    it('starts the wait over when the data needs the room again', () => {
        const run = axis([0, 100])
        // (a spike in one frame of every 50, so every 800 ms)
        expect(last(run(20_000, time => [2, time % 800 === 0 ? 94 : 5]))).toEqual([0, 100])
    })

    it('grows at once in the middle of tightening, and then waits again', () => {
        const run = axis([0, 1000])
        const [, partWay] = last(run(1150, () => [2, 5]))
        expect(partWay).toBeLessThan(1000)
        expect(partWay).toBeGreaterThan(10)
        const [, grown] = last(run(FRAME, () => [2, 1900]))
        expect(grown).toBe(1900)
        expect(last(run(900, () => [2, 5]))[1]).toBe(grown)
        expect(last(run(2500, () => [2, 5]))).toEqual([0, 10])
    })

    it("holds still, and starts the wait over, when there's no data", () => {
        const run = axis([0, 100])
        run(900, () => [2, 5])
        expect(last(run(5000, () => undefined))).toEqual([0, 100])
        expect(last(run(900, () => [2, 5]))).toEqual([0, 100])
        expect(last(run(2000, () => [2, 5]))).toEqual([0, 10])
    })

    it('never widens the axis, even when it was tighter than its start', () => {
        expect(last(axis([4, 6])(5000, () => [4.9, 5.1]))).toEqual([4, 6])
    })

    it("stays within the limits when the data is past them", () => {
        const run = axis([-20, 50], {...padded, min: -20, max: 50})
        const [min, max] = last(run(5000, () => [2, 500]))
        expect(max).toBe(50)
        expect(min).toBeLessThanOrEqual(0)
        expect(min).toBeGreaterThan(-1)
    })

    it('moves evenly in the scale\'s own space (e.g. logarithmically)', () => {
        const log = {...settings, domain: [1, 10] as Domain, padding: 0}
        const domains = axis([1, 100_000], log, d3.scaleLog())(3000, () => [2, 5])
        expect(last(domains)).toEqual([1, 10])
        const moving = domains.map(([, max]) => Math.log10(max)).filter(max => max < 5 && max > 1.5)
        const covered = moving.slice(1).map((max, i) => (moving[i] - max) / (moving[i] - 1))
        covered.forEach(fraction => expect(fraction).toBeCloseTo(1 - Math.exp(-FRAME / 170), 6))
    })

    it('takes about as long however often it draws, but never jumps', () => {
        const settledAt = (frame: number): number => {
            const domains = axis([0, 100])(4000, () => [2, 5], frame)
            return domains.findIndex(([, max]) => max === 10) * frame
        }
        expect(Math.abs(settledAt(8) - settledAt(40))).toBeLessThan(100)
        const domains = axis([0, 100])(6000, () => [2, 5], 500)
        const steps = domains.slice(1).map(([, max], i) => domains[i][1] - max)
        expect(Math.max(...steps)).toBeLessThan(30)
    })

    it('settles for noisy data, without growing and tightening in turns', () => {
        const run = axis([0, 1000], padded)
        const noise = (time: number): Domain => [20 + 3 * Math.sin(time / 90), 70 + 6 * Math.sin(time / 130)]
        expect(last(run(6000, noise))[1]).toBeLessThan(85)
        // (it may still grow a little, for a new extreme, but it doesn't tighten again)
        const domains = run(20_000, noise)
        domains.slice(1).forEach(([min, max], i) => {
            expect(min).toBeLessThanOrEqual(domains[i][0])
            expect(max).toBeGreaterThanOrEqual(domains[i][1])
        })
    })
})
