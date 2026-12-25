import {FastShiftArray} from "fast-shift-array";
import type {Datum} from "../../series/timeSeries";
import type {Aggregation} from "./aggregation";
import {type BinnedRow, binnedRowOf, dropCellsBefore, firstIndexFrom, heldTimesOf, interpolatedRowsOf, pointsInBin, visibleRowOf} from "./timeCells";

const at = (x: number, y = 1): Datum => ({x, y})
const dataOf = (...points: Array<Datum>): FastShiftArray<Datum> => FastShiftArray.fromArray(points)
const valuesOf = ({cells}: BinnedRow) => Array.from(cells, ([bin, {value}]) => [bin, value])

describe('putting points into time bins', () => {
    it('aggregates the points of each bin, with a point between two bins in the later one', () => {
        const row = binnedRowOf(undefined, dataOf(at(0, 1), at(9, 3), at(10, 5), at(35, 7)), 10, 'mean')
        expect(Array.from(row.cells.values())).toEqual([
            {start: 0, end: 10, value: 2, count: 2},
            {start: 10, end: 20, value: 5, count: 1},
            {start: 30, end: 40, value: 7, count: 1},
        ])
    })

    it('hands a function the points of the bin', () => {
        const spread: Aggregation<Datum> = points => Math.max(...points.map(({y}) => y)) - Math.min(...points.map(({y}) => y))
        expect(valuesOf(binnedRowOf(undefined, dataOf(at(1, 4), at(2, 9), at(11, 3)), 10, spread))).toEqual([[0, 5], [1, 0]])
    })

    it.each<Aggregation<Datum>>(['count', 'sum', 'mean', 'median', 'min', 'max', 'variance', 'latest', points => points.length])(
        'gives the same cells for points that arrive bit by bit as for all of them at once (%s)', aggregation => {
            const points = Array.from({length: 500}, (_, i) => at(i * 0.7, (i * 7919) % 101))
            const data = dataOf()
            let row: BinnedRow | undefined
            for (let i = 0; i < points.length;) {
                for (let chunk = 1 + i % 17; chunk > 0 && i < points.length; chunk--) data.push(points[i++])
                row = binnedRowOf(row, data, 2.1, aggregation)
            }
            expect(valuesOf(row!)).toEqual(valuesOf(binnedRowOf(undefined, dataOf(...points), 2.1, aggregation)))
        }
    )

    it('only calculates the latest bin again', () => {
        const aggregated: Array<number> = []
        const aggregation: Aggregation<Datum> = points => {
            aggregated.push(points[0].x)
            return points.length
        }
        const data = dataOf(at(1), at(11), at(21))
        const row = binnedRowOf(undefined, data, 10, aggregation)
        aggregated.length = 0
        data.push(at(22))
        binnedRowOf(row, data, 10, aggregation)
        expect(aggregated).toEqual([21])
        // (and nothing without new points)
        binnedRowOf(row, data, 10, aggregation)
        expect(aggregated).toEqual([21])
    })

    it('starts over for another bin size, aggregation, or data', () => {
        const data = dataOf(at(1, 5), at(11, 6))
        const row = binnedRowOf(undefined, data, 10, 'sum')
        expect(valuesOf(binnedRowOf(row, data, 20, 'sum'))).toEqual([[0, 11]])
        expect(valuesOf(binnedRowOf(row, data, 10, 'count'))).toEqual([[0, 1], [1, 1]])
        expect(valuesOf(binnedRowOf(row, dataOf(at(31, 2)), 10, 'sum'))).toEqual([[3, 2]])
    })

    it('forgets the cells whose points are gone, but keeps the value of the one that is losing them', () => {
        const data = dataOf(at(1), at(11), at(12), at(21))
        const row = binnedRowOf(undefined, data, 10, 'count')
        data.shift()
        data.shift()
        dropCellsBefore(binnedRowOf(row, data, 10, 'count'), data[0].x)
        expect(valuesOf(row)).toEqual([[1, 2], [2, 1]])
    })

    it('finds a cell\'s points', () => {
        const data = dataOf(at(5), at(10), at(15), at(20))
        expect(firstIndexFrom(data, 10)).toBe(1)
        expect(firstIndexFrom(data, 21)).toBe(4)
        expect(pointsInBin(data, 1, 10)).toEqual([at(10), at(15)])
        expect(pointsInBin(data, 7, 10)).toEqual([])
        // (0.3 / 0.1 is just below 3)
        expect(pointsInBin(dataOf(at(0.2), at(0.3)), 3, 0.1)).toEqual([at(0.3)])
    })
})

describe('the visible part of a row', () => {
    const rowOf = (...points: Array<Datum>) => binnedRowOf(undefined, dataOf(...points), 10, 'mean')
    const startsOf = (cells: Array<{start: number}>) => cells.map(({start}) => start)

    it('has the cells that are at least partly in the interval', () => {
        const row = rowOf(at(5), at(15), at(25), at(35), at(45))
        const {cells, missing} = visibleRowOf(row, [15, 35], [5, 60])
        expect(startsOf(cells)).toEqual([10, 20, 30])
        expect(missing).toEqual([])
    })

    it('finds the bins without a value', () => {
        const {cells, missing} = visibleRowOf(rowOf(at(5), at(35), at(45, NaN), at(55)), [0, 100], [5, 60])
        expect(startsOf(cells)).toEqual([0, 30, 50])
        expect(missing).toEqual([[10, 30], [40, 50]])
    })

    it('is missing data after a row has gone quiet, and before it started, but not outside of the chart\'s data', () => {
        const row = rowOf(at(35))
        expect(visibleRowOf(row, [0, 200], [15, 75]).missing).toEqual([[10, 30], [40, 70]])
        expect(visibleRowOf(rowOf(), [0, 200], [15, 75]).missing).toEqual([[10, 70]])
    })

    it('ends the latest bin at the latest time, and doesn\'t call it missing when it has no point yet', () => {
        expect(visibleRowOf(rowOf(at(5), at(13)), [0, 100], [5, 16]).cells[1]).toMatchObject({start: 10, end: 16})
        expect(visibleRowOf(rowOf(at(5)), [0, 100], [5, 16]).missing).toEqual([])
    })

    it('has nothing without data', () => {
        expect(visibleRowOf(rowOf(), [0, 100], [Infinity, -Infinity])).toEqual({cells: [], missing: []})
    })

    it('copes with bins that are far smaller than the interval', () => {
        const row = binnedRowOf(undefined, dataOf(at(1), at(1000)), 1e-6, 'count')
        expect(visibleRowOf(row, [0, 1e6], [1, 1000]).cells).toHaveLength(2)
    })
})

describe('filling in the gaps between rows', () => {
    // (one point for each bin of 10, from 0; NaN for none)
    const placed = (index: number, values: Array<number>, interval: [number, number], held: [number, number]) => {
        const binned = binnedRowOf(undefined, dataOf(...values.flatMap((y, i) => Number.isNaN(y) ? [] : [at(10 * i + 5, y)])), 10, 'mean')
        return {index, binned, visible: visibleRowOf(binned, interval, held)}
    }
    const fill = (interval: [number, number], ...rows: Array<Array<number>>) => {
        const held: [number, number] = [5, 10 * rows[0].length - 5]
        return interpolatedRowsOf(rows.map((values, i) => placed(i, values, interval, held)), rows.length, interval, held)
    }
    const interpolated = ({cells}: {cells: Array<{start: number, value: number, interpolated?: boolean}>}) =>
        cells.filter(cell => cell.interpolated).map(({start, value}) => [start, value])

    it('uses the cells before and after, and those of the rows above and below', () => {
        const [, row] = fill([0, 100], [2, 2, 2, 2], [4, NaN, 8, 8], [6, 6, 6, 6])
        expect(interpolated(row)).toEqual([[10, 5]])
        expect(row.missing).toEqual([])
        expect(row.cells).toHaveLength(4)
    })

    it('leaves what isn\'t between cells with data, or is next to the bin that is still filling up', () => {
        const [row] = fill([0, 100], [NaN, 1, NaN, 3, NaN, 9])
        expect(interpolated(row)).toEqual([[20, 2]])
        expect(row.missing).toEqual([[0, 10], [40, 50]])
    })

    it('gives a cell the same value, however far it is zoomed in', () => {
        const values = [0, ...Array.from({length: 98}, () => NaN), 99, 99]
        const [far] = fill([0, 1010], values)
        const [near] = fill([500, 505], values)
        expect(interpolated(near)).toEqual([[500, expect.closeTo(50)]])
        expect(interpolated(far)[49]).toEqual(interpolated(near)[0])
    })

    it('counts the cells just outside of the view', () => {
        const [row] = fill([12, 18], [2, NaN, 4, 4])
        expect(interpolated(row)).toEqual([[10, 3]])
    })
})

describe('with times since 1970', () => {
    const now = 1_790_000_000_000

    it.each([25, 100, 1000, 60_000])('puts the points in the bins they are in (%d ms)', binSize => {
        const first = binSize * Math.ceil(now / binSize)
        const times = [0, 0.4, 0.6, 0.99].map(place => first + Math.floor(place * binSize))
        const data = dataOf(...times.map(time => at(time, 1)), at(first + binSize, 1))
        const {cells} = binnedRowOf(undefined, data, binSize, 'count')
        expect(Array.from(cells.values(), ({start, count}) => [start - first, count])).toEqual([[0, 4], [binSize, 1]])
        expect(pointsInBin(data, first / binSize, binSize)).toHaveLength(4)
    })
})

describe('heldTimesOf', () => {
    it('leaves out points without a time', () => {
        expect(heldTimesOf(dataOf(at(NaN, 1), at(3, 1), at(NaN, 1), at(7, 1), at(NaN, 1)))).toEqual([3, 7])
        expect(heldTimesOf(dataOf(at(NaN, 1)))).toBeUndefined()
        expect(heldTimesOf(dataOf())).toBeUndefined()
    })
})
