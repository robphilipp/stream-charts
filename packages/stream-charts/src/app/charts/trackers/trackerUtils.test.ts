import {scaleBand, scaleLinear} from "d3";
import {AxisType, type ContinuousNumericAxis, type OrdinalStringAxis} from "../axes/axes";
import {axisValueAt} from "./trackerUtils";

const ordinalAxis = (categories: Array<string>, range: [number, number]): OrdinalStringAxis =>
    ({axisType: AxisType.OrdinalString, scale: scaleBand<string>().domain(categories).range(range)} as OrdinalStringAxis)

describe('axisValueAt', () => {
    it('is the number at the position for a continuous axis', () => {
        const axis = {axisType: AxisType.ContinuousNumeric, scale: scaleLinear().domain([0, 10]).range([0, 100])} as ContinuousNumericAxis
        expect(axisValueAt(axis, 50)).toEqual({value: 5})
    })

    it('is the category at the position, and its index, for a category axis', () => {
        const axis = ordinalAxis(['a', 'b', 'c'], [0, 300])
        expect(axisValueAt(axis, 0)).toEqual({value: 0, category: 'a'})
        expect(axisValueAt(axis, 150)).toEqual({value: 1, category: 'b'})
        expect(axisValueAt(axis, 299)).toEqual({value: 2, category: 'c'})
    })

    it('follows the axis when it is zoomed and panned', () => {
        expect(axisValueAt(ordinalAxis(['a', 'b', 'c'], [-300, 300]), 50)).toEqual({value: 1, category: 'b'})
    })

    it('is the nearest category past the ends of a category axis', () => {
        const axis = ordinalAxis(['a', 'b', 'c'], [0, 300])
        expect(axisValueAt(axis, -5)).toEqual({value: 0, category: 'a'})
        expect(axisValueAt(axis, 305)).toEqual({value: 2, category: 'c'})
    })

    it('is not a number when there are no categories', () => {
        expect(axisValueAt(ordinalAxis([], [0, 300]), 10)).toEqual({value: NaN})
    })
})
