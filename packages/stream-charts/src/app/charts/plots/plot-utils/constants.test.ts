import * as d3 from "d3";
import {areaCurveFor, NoCurveFactory} from "./constants";

const POINTS: Array<[number, number]> = [[0, 0], [10, 5], [20, 0]]

describe('NoCurveFactory', () => {
    it("should not be replaced by a property's default", () => {
        const curveOf = ({interpolation = d3.curveLinear}: { interpolation?: d3.CurveFactory }): d3.CurveFactory => interpolation
        expect(curveOf({interpolation: NoCurveFactory})).toBe(NoCurveFactory)
    })

    it('should draw no line', () => {
        expect(d3.line().curve(NoCurveFactory)(POINTS)).toBeNull()
    })
})

describe('areaCurveFor', () => {
    it("should be the line's curve, or straight without a line", () => {
        expect(areaCurveFor(d3.curveStep)).toBe(d3.curveStep)
        expect(areaCurveFor(NoCurveFactory)).toBe(d3.curveLinear)
    })
})
