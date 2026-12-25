import {scaleLinear, scaleLog, variance} from "d3";
import {continuous2DDatumOf, type Continuous2DDatum} from "../../series/continuous2DSeries";
import {type Aggregation, binIndexOf} from "./aggregation";
import {interpolatedGridOf, placedCellRectangles, placedCells, pointGridOf} from "./pointGrid";

const point = continuous2DDatumOf

describe('binIndexOf', () => {
    it('is the bin that holds the coordinate', () => {
        expect(binIndexOf(0, 0.5)).toBe(0)
        expect(binIndexOf(0.49, 0.5)).toBe(0)
        expect(binIndexOf(0.5, 0.5)).toBe(1)
        expect(binIndexOf(-0.1, 0.5)).toBe(-1)
        expect(binIndexOf(-0.5, 0.5)).toBe(-1)
    })

    it('puts every edge in the bin that starts there, despite rounding', () => {
        for (let i = -1000; i <= 1000; i++) {
            expect(binIndexOf(Number((i * 0.1).toFixed(1)), 0.1) - i).toBe(0)
        }
    })
})

describe('pointGridOf', () => {
    const valueOf = (aggregation: Aggregation, ...points: Array<Continuous2DDatum>): number | undefined =>
        pointGridOf([points], 1, 1, aggregation).get(0)?.get(0)?.value

    it('puts the points of all the series into the cells of one grid', () => {
        const grid = pointGridOf([[point(0.1, 0.1, 1), point(2.5, 0.1, 2)], [point(0.9, 1.9, 5), point(0.2, 1.1, 3)]], 1, 2, 'count')
        expect(Array.from(grid.keys())).toEqual([0])
        expect(grid.get(0)?.get(0)).toEqual({x: [0, 1], y: [0, 2], value: 3, count: 3, time: 5})
        expect(grid.get(0)?.get(2)).toEqual({x: [2, 3], y: [0, 2], value: 1, count: 1, time: 2})
        expect(grid.get(0)?.size).toBe(2)
    })

    it('aggregates the values in each of the built-in ways', () => {
        const values = [3, -1, 7, 4]
        // (the latest point isn't the last one)
        const points = values.map((value, i) => point(0.5, 0.5, [10, 20, 40, 30][i], value))
        expect(valueOf('count', ...points)).toBe(4)
        expect(valueOf('sum', ...points)).toBe(13)
        expect(valueOf('mean', ...points)).toBeCloseTo(3.25)
        expect(valueOf('median', ...points)).toBe(3.5)
        expect(valueOf('min', ...points)).toBe(-1)
        expect(valueOf('max', ...points)).toBe(7)
        expect(valueOf('variance', ...points)).toBeCloseTo(variance(values)!)
        expect(valueOf('stdDev', ...points)).toBeCloseTo(Math.sqrt(variance(values)!))
        expect(valueOf('latest', ...points)).toBe(7)
    })

    it('keeps the variance accurate for large values', () => {
        expect(valueOf('variance', ...[1, 2, 3].map(value => point(0, 0, 0, 1e9 + value)))).toBeCloseTo(1)
    })

    it('has no variance for a single point', () => {
        expect(valueOf('variance', point(0, 0, 0, 5))).toBeNaN()
        expect(valueOf('stdDev', point(0, 0, 0, 5))).toBeNaN()
    })

    it('counts points without a value, but otherwise leaves them out', () => {
        const points = [point(0, 0, 1, 2), point(0, 0, 2, NaN), point(0, 0, 0, 4)]
        expect(valueOf('count', ...points)).toBe(3)
        expect(valueOf('mean', ...points)).toBe(3)
        expect(valueOf('median', ...points)).toBe(3)
        expect(valueOf('latest', ...points)).toBe(2)
        expect(valueOf('sum', point(0, 0, 1, NaN))).toBeNaN()
    })

    it('sums to the count when the points have no values of their own', () => {
        expect(valueOf('sum', point(0, 0, 1), point(0.5, 0.5, 2))).toBe(2)
    })

    it('hands a function all of the cell\'s points', () => {
        const spanOf = (points: ReadonlyArray<Continuous2DDatum>): number =>
            Math.max(...points.map(({time}) => time)) - Math.min(...points.map(({time}) => time))
        expect(valueOf(spanOf, point(0, 0, 5), point(0.5, 0, 25), point(1.5, 0, 100))).toBe(20)
    })

    it('leaves out points without a place', () => {
        expect(pointGridOf([[point(NaN, 0, 0), point(0, Infinity, 0)]], 1, 1, 'count').size).toBe(0)
    })
})

describe('placedCells', () => {
    const xScale = scaleLinear().domain([0, 10]).range([0, 100])
    const yScale = scaleLinear().domain([0, 10]).range([50, 0])
    const placesOf = (points: Array<Continuous2DDatum>, pixelRatio = 1) =>
        placedCells(pointGridOf([points], 1, 1, 'sum'), xScale, yScale, 100, 50, pixelRatio)
            .map(({x, y, width, height}) => [x, y, width, height])

    it('places the cells, with y going up', () => {
        expect(placesOf([point(0.5, 0.5, 0), point(3.5, 8.5, 0)])).toEqual([[0, 45, 10, 5], [30, 5, 10, 5]])
    })

    it('leaves out cells that are off the screen, or without a value', () => {
        expect(placesOf([point(-0.5, 5, 0), point(10, 5, 0), point(5, -0.5, 0), point(5, 10, 0), point(5, 5, 0, NaN)])).toEqual([])
    })

    it('leaves no gaps between neighbors', () => {
        const scale = scaleLinear().domain([0, 10]).range([0, 97])
        const cells = placedCells(
            pointGridOf([Array.from({length: 10}, (_, i) => point(i, 0, 0))], 1, 1, 'count'), scale, yScale, 97, 50, 2
        )
        for (let i = 1; i < cells.length; i++) expect(cells[i].x).toBeCloseTo(cells[i - 1].x + cells[i - 1].width)
        expect(cells).toHaveLength(10)
    })

    it('leaves out cells that have no place on a logarithmic axis', () => {
        const log = scaleLog().domain([1, 100]).range([0, 100])
        const grid = pointGridOf([[point(-5, 0, 0), point(5, 0, 0)]], 1, 1, 'count')
        expect(placedCells(grid, log, yScale, 100, 50, 1).map(({cell}) => cell.x)).toEqual([[5, 6]])
    })

    it('groups the rectangles by color', () => {
        const cells = placedCells(pointGridOf([[point(0, 0, 0, 0), point(1, 0, 0, 1)]], 1, 1, 'sum'), xScale, yScale, 100, 50, 1)
        expect(placedCellRectangles(cells, [0, 1], 2)).toEqual([[0, 45, 10, 5], [10, 45, 10, 5]])
    })
})

describe('interpolatedGridOf', () => {
    const point = (x: number, y: number, value: number) => ({x, y, time: 0, value})
    const grid = pointGridOf([[point(-0.5, 0.5, 2), point(2.5, 0.5, 8), point(0.5, 3.5, 1)]], 1, 1, 'mean')

    it('fills in the cells between those with a value', () => {
        const filled = interpolatedGridOf(grid, 1, 1, {x: [0, 3], y: [4, 0]}, 7)
        expect(Array.from(filled.get(0)!.keys()).sort()).toEqual([-1, 0, 1, 2])
        expect(filled.get(0)!.get(0)).toEqual({x: [0, 1], y: [0, 1], value: 4, count: 0, time: 7, interpolated: true})
        expect(filled.get(0)!.get(1)!.value).toBeCloseTo(6)
        expect(filled.get(3)).toBe(grid.get(3))
        expect(grid.get(0)!.size).toBe(2)
    })

    it('gives a cell the same value, however far it is zoomed in', () => {
        const wide = pointGridOf([[point(0.5, 50.5, 0), point(100.5, 50.5, 100), point(50.5, 0.5, 20), point(50.5, 100.5, 40)]], 1, 1, 'mean')
        const valueIn = (x: [number, number], y: [number, number]) => interpolatedGridOf(wide, 1, 1, {x, y}, 7).get(50)?.get(50)?.value
        expect(valueIn([0, 101], [0, 101])).toBeCloseTo(40)
        expect(valueIn([49, 52], [49, 52])).toBeCloseTo(40)
    })

    it('leaves a grid with a huge number of cells in view alone', () => {
        expect(interpolatedGridOf(grid, 1, 1, {x: [0, 1000], y: [0, 1000]}, 7)).toBe(grid)
    })
})

describe('placedCells on a log axis', () => {
    it('shows the part of a cell that is on the axis', () => {
        const grid = pointGridOf([[5, 15, -5].map(x => ({x, y: 5, time: 0, value: x}))], 10, 10, 'mean')
        const x = scaleLog().domain([1, 1000]).range([0, 300])
        const placed = placedCells(grid, x, scaleLinear().domain([0, 10]).range([100, 0]), 300, 100, 1)
        expect(placed.map(({cell, x, width}) => [cell.value, x, width])).toEqual([[5, 0, 100], [15, 100, 30]])
    })
})
