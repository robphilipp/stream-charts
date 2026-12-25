import {scaleBand, scaleLinear} from "d3";
import {continuous2DDatumOf} from "../../series/continuous2DSeries";
import {pointGridOf} from "./pointGrid";
import {binPlaces, canInterpolate, categoryPlaces, type CellInterpolation, paintSurface, pixelBinsFor} from "./smoothGrid";

// 5 columns of 10 pixels, and 1 row (or more) of 10 pixels
const xScale = scaleLinear().domain([0, 5]).range([0, 50])
const LEVELS = 1000
// (level + 1, so that 0 is a pixel that hasn't been colored)
const colors = Uint32Array.from({length: LEVELS}, (_, i) => i + 1)

function surfaceOf(values: Array<Array<number>>, interpolation: Exclude<CellInterpolation, 'none'>): (x: number, y: number) => number | undefined {
    const height = 10 * values.length
    const yScale = scaleLinear().domain([0, values.length]).range([height, 0])
    const points = values.flatMap((row, r) => row.map((value, c) => continuous2DDatumOf(c + 0.5, r + 0.5, 0, value)))
    const pixels = new Uint32Array(50 * height)
    paintSurface(
        pointGridOf([points], 1, 1, 'mean'),
        pixelBinsFor(binPlaces(xScale, 1), 50, interpolation), pixelBinsFor(binPlaces(yScale, 1), height, interpolation),
        [0, 1], colors, pixels
    )
    return (x, y) => pixels[y * 50 + x] === 0 ? undefined : pixels[y * 50 + x] / LEVELS
}

describe('pixelBinsFor', () => {
    it.each(['linear', 'smooth'] as const)('has weights that add up to 1 (%s)', interpolation => {
        const {bins, weights} = pixelBinsFor(binPlaces(xScale, 1), 50, interpolation)
        expect(bins[0]).toBe(0)
        expect(bins[49]).toBe(4)
        bins.forEach((_, i) => {
            const own = weights.slice(3 * i, 3 * i + 3)
            expect(own[0] + own[1] + own[2]).toBeCloseTo(1)
            expect(Math.min(...own)).toBeGreaterThanOrEqual(0)
        })
    })

    it('tells whether the cells are large enough to interpolate between', () => {
        expect(canInterpolate(pixelBinsFor(binPlaces(xScale, 1), 50, 'linear'))).toBe(true)
        expect(canInterpolate(pixelBinsFor(binPlaces(xScale, 0.01), 50, 'linear'))).toBe(false)
    })
})

describe('categoryPlaces', () => {
    it('counts the categories from the start of the axis, also off the screen', () => {
        // (zoomed and panned, so that the first category is off the screen)
        const placeOf = categoryPlaces(scaleBand().domain(['a', 'b', 'c']).range([-10, 20]))
        expect(placeOf(-10)).toBeCloseTo(0)
        expect(placeOf(0)).toBeCloseTo(1)
        expect(placeOf(15)).toBeCloseTo(2.5)
    })

    it('follows an axis that runs the other way', () => {
        const placeOf = categoryPlaces(scaleBand().domain(['a', 'b', 'c']).range([30, 0]))
        expect(placeOf(25)).toBeCloseTo(0.5)
        expect(placeOf(5)).toBeCloseTo(2.5)
    })

    it('works for a single category', () => {
        expect(categoryPlaces(scaleBand().domain(['a']).range([0, 10]))(5)).toBeCloseTo(0.5)
    })
})

describe('paintSurface', () => {
    it('runs in straight lines between the centers of the cells', () => {
        const surface = surfaceOf([[0, 1, 1, 0.5, 0.5]], 'linear')
        // (from 0 at x = 5 to 1 at x = 15)
        expect(surface(4, 5)).toBeCloseTo(0, 1)
        expect(surface(9, 5)).toBeCloseTo(0.45, 1)
        expect(surface(12, 5)).toBeCloseTo(0.75, 1)
        expect(surface(20, 5)).toBeCloseTo(1, 1)
    })

    it('interpolates along the y-axis, too, which goes up', () => {
        const surface = surfaceOf([[0, 0, 0, 0, 0], [1, 1, 1, 1, 1]], 'linear')
        expect(surface(25, 2)).toBeCloseTo(1, 1)
        expect(surface(25, 10)).toBeCloseTo(0.45, 1)
        expect(surface(25, 17)).toBeCloseTo(0, 1)
    })

    it.each(['linear', 'smooth'] as const)('keeps an even surface even, up to its edges (%s)', interpolation => {
        const surface = surfaceOf([[0.5, 0.5, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5, 0.5]], interpolation)
        for (let x = 0; x < 50; x++) for (let y = 0; y < 20; y++) expect(surface(x, y)).toBeCloseTo(0.5, 2)
    })

    it('evens out a peak when smooth, without going past the values', () => {
        const surface = surfaceOf([[0, 0, 1, 0, 0]], 'smooth')
        expect(surface(25, 5)).toBeCloseTo(0.75, 1)
        for (let x = 0; x < 50; x++) expect(surface(x, 5)).toBeLessThanOrEqual(0.76)
    })

    it.each(['linear', 'smooth'] as const)('leaves missing cells missing, and their neighbors alone (%s)', interpolation => {
        const surface = surfaceOf([[0.5, 0.5, NaN, 0.5, 0.5]], interpolation)
        for (let x = 0; x < 50; x++) {
            if (x >= 20 && x < 30) expect(surface(x, 5)).toBeUndefined()
            else expect(surface(x, 5)).toBeCloseTo(0.5, 2)
        }
    })
})
