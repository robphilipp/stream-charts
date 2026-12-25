import {interpolatedValuesOf} from "./missingData";

const _ = NaN
const fill = (...rows: Array<Array<number>>) => {
    const filled = Array.from(interpolatedValuesOf(Float64Array.from(rows.flat()), rows[0].length))
    return rows.map((row, r) => filled.slice(r * row.length, (r + 1) * row.length))
}

describe('interpolating missing values', () => {
    it('runs in a straight line across a gap in a row, or in a column', () => {
        const rounded = (values: Array<number>) => values.map(value => Math.round(value * 1e6) / 1e6)
        expect(rounded(fill([2, _, _, _, 10])[0])).toEqual([_, 4, 6, 8, _])
        expect(rounded(fill([2], [_], [_], [8]).flat())).toEqual([_, 4, 6, _])
    })

    it('uses the cells on all four sides, the closest ones the most', () => {
        expect(fill([_, 1, _], [2, _, 4], [_, 5, _])[1][1]).toBeCloseTo(3)
        // left and right are 2 away, and above and below 1
        expect(fill([_, _, 6, _, _], [0, _, _, _, 0], [_, _, 6, _, _])[1][2]).toBeCloseTo(4)
    })

    it('leaves out the values that are there, and the places that aren\'t between two of them', () => {
        expect(fill([_, 1, 1, _], [_, 1, 1, _])).toEqual([[_, _, _, _], [_, _, _, _]])
        // (one side only: at the end of a row, and in a corner)
        expect(fill([1, _], [_, 1])).toEqual([[_, _], [_, _]])
        expect(fill([_, _])).toEqual([[_, _]])
        expect(Array.from(interpolatedValuesOf(new Float64Array(0), 0))).toEqual([])
    })

    it('stays within the values around it', () => {
        const rows = Array.from({length: 20}, (_row, r) => Array.from({length: 30}, (_column, c) => (r * 7 + c * 13) % 5 < 2 ? NaN : (r * c) % 10))
        fill(...rows).flat().filter(value => !Number.isNaN(value)).forEach(value => {
            expect(value).toBeGreaterThanOrEqual(0)
            expect(value).toBeLessThanOrEqual(9)
        })
    })

    it('gives a part of a grid the same values as the whole, with the nearest values beyond its edges', () => {
        const rows = [[1, _, _, _, _, 7], [_, _, _, _, _, _], [_, _, _, 5, _, _], [_, _, _, _, _, _], [3, _, 8, _, 2, _]]
        const whole = fill(...rows)
        // rows 1 to 3 of columns 1 to 4
        const part = Float64Array.from(rows.slice(1, 4).flatMap(row => row.slice(1, 5)))
        const filled = Array.from(interpolatedValuesOf(part, 4, {
            left: [], right: [],
            above: [],
            below: [undefined, {value: 8, distance: 1}, undefined, {value: 2, distance: 1}],
        }))
        expect(filled).toEqual(whole.slice(1, 4).flatMap(row => row.slice(1, 5)))
        const across = Array.from(interpolatedValuesOf(Float64Array.of(_, _), 2, {
            left: [{value: 1, distance: 2}], right: [{value: 7, distance: 2}], above: [], below: [],
        }))
        expect(across).toEqual(whole[0].slice(2, 4))
    })
})
