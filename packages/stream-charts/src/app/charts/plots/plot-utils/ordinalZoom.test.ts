import {OrdinalAxisRange} from "../../axes/OrdinalAxisRange";
import {intervalFromFractions, pannedInterval, zoomFractionsOf} from "./ordinalZoom";

describe('zooming and panning category axes', () => {
    it('restores a zoom on a plot of another size', () => {
        const fractions = zoomFractionsOf(OrdinalAxisRange.from(-50, 150, 0, 100))
        expect(fractions).toEqual([-0.5, 1.5])
        expect(intervalFromFractions(OrdinalAxisRange.from(0, 300, 0, 300), fractions!).asTuple()).toEqual([-150, 450])
    })

    it('has no fractions for an axis without a length', () => {
        expect(zoomFractionsOf(OrdinalAxisRange.from(0, 0, 0, 0))).toBeUndefined()
    })

    it('pans a zoomed axis', () => {
        const range = OrdinalAxisRange.from(-50, 150, 0, 100)
        expect(pannedInterval(range, 20).asTuple()).toEqual([-30, 170])
        expect(pannedInterval(range, -20).asTuple()).toEqual([-70, 130])
    })

    it('stops at the ends of the axis, however far the drag goes', () => {
        const range = OrdinalAxisRange.from(-50, 150, 0, 100)
        expect(pannedInterval(range, 500).asTuple()).toEqual([0, 200])
        expect(pannedInterval(range, -500).asTuple()).toEqual([-100, 100])
    })

    it('doesn\'t pan an axis that isn\'t zoomed', () => {
        expect(pannedInterval(OrdinalAxisRange.from(0, 100), 10).asTuple()).toEqual([0, 100])
        expect(pannedInterval(OrdinalAxisRange.from(0, 100), -10).asTuple()).toEqual([0, 100])
    })
})
