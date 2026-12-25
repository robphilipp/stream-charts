import {FastShiftArray} from "fast-shift-array";
import {type OrdinalDatum, ordinalDatumOf} from "../../series/ordinalSeries";
import {interpolatedOrdinalRowsOf, ordinalBinnedRowOf} from "./ordinalBins";
import {isTimeBinSize, pointsInTimeBin} from "./timeWindow";

const dataOf = (...points: Array<OrdinalDatum>): FastShiftArray<OrdinalDatum> => FastShiftArray.fromArray(points)
const bin = (latest: number, binSize = 25) => ({latest, binSize})

describe('the cells of a row of a heatmap with two category axes', () => {
    const data = dataOf(
        ordinalDatumOf(5, 'a', 100), ordinalDatumOf(5, 'c', 100),
        ordinalDatumOf(10, 'a', 1), ordinalDatumOf(12, 'b', 5), ordinalDatumOf(20, 'a', 3)
    )

    it('aggregate the points of the latest time bin', () => {
        expect(ordinalBinnedRowOf(undefined, data, bin(30), 'mean').cells).toEqual([
            {ordinal: 'a', value: 2, count: 2, time: 20},
            {ordinal: 'b', value: 5, count: 1, time: 12},
        ])
        expect(ordinalBinnedRowOf(undefined, data, bin(31), points => points.length).cells.map(({value}) => value)).toEqual([2, 1])
    })

    it('are gone when no points have arrived for a bin size', () => {
        expect(ordinalBinnedRowOf(undefined, data, bin(40), 'mean').cells.map(({ordinal}) => ordinal)).toEqual(['a'])
        expect(ordinalBinnedRowOf(undefined, data, bin(45), 'mean').cells).toEqual([])
    })

    it('have one point each when there is one for each bin, in spite of rounding', () => {
        const regular = dataOf(...Array.from({length: 100}, (_, i) => ordinalDatumOf(i * 0.1, 'a', i)))
        for (let i = 1; i < 100; i++) expect(pointsInTimeBin(regular, bin(i * 0.1, 0.1)).filter(({value}) => value <= i)).toHaveLength(1)
    })

    it('count all the points when the time bin is endless', () => {
        expect(ordinalBinnedRowOf(undefined, data, bin(30, Infinity), 'count').cells.map(({count}) => count)).toEqual([3, 1, 1])
        expect(pointsInTimeBin(dataOf(), bin(-Infinity, Infinity))).toEqual([])
    })

    it('need a time bin with a length', () => {
        expect([25, 0.1, Infinity, 0, -1, NaN].map(isTimeBinSize)).toEqual([true, true, true, false, false, false])
    })

    it('are only calculated again when something has changed', () => {
        const row = ordinalBinnedRowOf(undefined, data, bin(30), 'mean')
        expect(ordinalBinnedRowOf(row, data, bin(30), 'mean')).toBe(row)
        expect(ordinalBinnedRowOf(row, data, bin(30), 'max').cells[0].value).toBe(3)
        expect(ordinalBinnedRowOf(row, data, bin(30, 100), 'count').cells[0].count).toBe(3)
        expect(ordinalBinnedRowOf(row, data, bin(35), 'mean').cells.map(({value}) => value)).toEqual([5, 3])
        data.push(ordinalDatumOf(30, 'd', 7))
        expect(ordinalBinnedRowOf(row, data, bin(30), 'mean').cells).toHaveLength(3)
    })
})

describe('filling in the missing cells', () => {
    const rowOf = (values: Record<string, number>) => ordinalBinnedRowOf(
        undefined, dataOf(...Object.entries(values).map(([ordinal, value]) => ordinalDatumOf(1, ordinal, value))), bin(9), 'mean'
    )

    it('interpolates them from their row and column, in the order of the axes', () => {
        const rows = new Map([['r3', rowOf({a: 9, b: 6, c: 9})], ['r1', rowOf({a: 1, b: 2, c: 1})], ['r2', rowOf({c: 5, a: 3, b: NaN})]])
        const filled = interpolatedOrdinalRowsOf(rows, ['a', 'b', 'c'], ['r1', 'r2', 'r3'])
        expect(filled.get('r2')!.cells).toHaveLength(3)
        expect(filled.get('r2')!.cells.find(({ordinal}) => ordinal === 'b'))
            .toEqual({ordinal: 'b', value: 4, count: 1, time: 9, interpolated: true})
        expect(filled.get('r1')).toBe(rows.get('r1'))
        // (the row itself is left as it was)
        expect(rows.get('r2')!.cells.some(({interpolated}) => interpolated)).toBe(false)
    })
})

describe('with times since 1970', () => {
    it.each([1, 10, 100, 1000])('leaves out the points that are a bin size old (%d ms)', binSize => {
        const now = 1_790_000_000_000
        const data = dataOf(...[0, 1, 2].map(i => ordinalDatumOf(now + i * binSize, 'a')))
        expect(pointsInTimeBin(data, {latest: now + 2 * binSize, binSize})).toHaveLength(1)
        expect(pointsInTimeBin(data, {latest: now + 2 * binSize, binSize: Infinity})).toHaveLength(3)
    })
})
