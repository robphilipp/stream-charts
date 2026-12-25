import {FastShiftArray} from "fast-shift-array";
import {type OrdinalDatum, ordinalDatumOf} from "../../series/ordinalSeries";
import {ordinalBinnedRowOf} from "./ordinalBins";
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
