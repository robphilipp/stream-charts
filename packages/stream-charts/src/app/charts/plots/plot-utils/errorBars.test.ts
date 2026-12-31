import * as d3 from "d3";
import {capWidthFor, drawErrorArea, drawErrorBars, type ErrorSpan, errorStretches, valuesWithErrors} from "./errorBars";
import {type Datum, datumOf} from "../../series/timeSeries";
import {visibleExtent} from "../../axes/autoScale";

/**
 * A minimal fake of `CanvasRenderingContext2D` that records what's drawn (no jsdom in this project)
 */
function fakeContext() {
    const drawn: Array<{kind: string, color: string, alpha: number, lineWidth: number, path: Array<string>}> = []
    let path: Array<string> = []
    const record = (kind: string, color: string, what: Array<string>) =>
        drawn.push({kind, color, alpha: context.globalAlpha, lineWidth: context.lineWidth, path: what})
    const context = {
        strokeStyle: '',
        fillStyle: '',
        lineWidth: 1,
        globalAlpha: 1,
        beginPath: () => { path = [] },
        moveTo: (x: number, y: number) => path.push(`M${x},${y}`),
        lineTo: (x: number, y: number) => path.push(`L${x},${y}`),
        closePath: () => path.push('Z'),
        stroke: () => record('stroke', context.strokeStyle, path),
        fill: () => record('fill', context.fillStyle, path),
        fillRect: (...rect: Array<number>) => record('rect', context.fillStyle, [rect.join(',')]),
    }
    return {context: context as unknown as CanvasRenderingContext2D, drawn}
}

// one pixel per unit, with y running up from the bottom (at 100)
const xScale = d3.scaleLinear([0, 100], [0, 100])
const yScale = d3.scaleLinear([0, 100], [100, 0])
const span = (x: number, lower: number, upper: number): ErrorSpan => ({x, lower, upper})

describe('errorStretches', () => {
    const stretchesOf = (data: Array<Datum>, startIndex: number = 0) => 
        errorStretches(data, startIndex, xScale, yScale, 100)
            // (without the scales' rounding errors)
            .map(stretch => stretch.map(({x, lower, upper}) => span(Math.round(x), Math.round(lower), Math.round(upper))))

    it('should give the spans on screen, for each of the forms of error', () => {
        expect(stretchesOf([
            datumOf(10, 50, 5),
            datumOf(20, 50, {minus: 10, plus: 20}),
            datumOf(30, 50, {lower: 45, upper: 80}),
        ])).toEqual([[span(10, 55, 45), span(20, 60, 30), span(30, 55, 20)]])
    })

    it('should break where points have no (valid) error', () => {
        expect(stretchesOf([datumOf(10, 50), datumOf(20, 50, 5), datumOf(30, 50, -5), datumOf(40, 50, 5), datumOf(50, 50, 5), datumOf(60, 50, NaN)]))
            .toEqual([[span(20, 55, 45)], [span(40, 55, 45), span(50, 55, 45)]])
    })

    it('should give nothing when there are no errors', () => {
        expect(stretchesOf([])).toEqual([])
        expect(stretchesOf([datumOf(10, 50), datumOf(20, 50)])).toEqual([])
    })

    it('should only include the points on screen, and the one before them', () => {
        const data = [-20, -10, 10, 90, 110, 120].map(x => datumOf(x, 50, 5))
        expect(stretchesOf(data, 1)).toEqual([[span(-10, 55, 45), span(10, 55, 45), span(90, 55, 45)]])
    })

    it('should run past the end of a log axis when the lower end is at or below 0', () => {
        const log = d3.scaleLog([1, 100], [100, 0])
        const stretches = errorStretches([datumOf(10, 10, 10), datumOf(20, 10, 50), datumOf(30, -1, 50)], 0, xScale, log, 100)
        expect(stretches).toHaveLength(1)
        expect(stretches[0].map(({lower}) => lower)).toEqual([120, 120])
        expect(stretches[0][1].upper).toBeCloseTo(log(60))
    })

    it('should leave out a point whose value is missing, though its bounds are not', () => {
        expect(stretchesOf([datumOf(10, NaN, {lower: 10, upper: 20})])).toEqual([])
    })
})

describe('valuesWithErrors', () => {
    const extentOf = (data: Array<Datum>, scale: d3.ScaleContinuousNumeric<number, number>) =>
        visibleExtent(data, [0, 100], scale, true, datum => datum.x, valuesWithErrors)

    it('should make an auto-scaling axis have room for the errors, and for points without one', () => {
        expect(extentOf([datumOf(10, 50, 5), datumOf(20, 40), datumOf(30, 50, {minus: 1, plus: 20})], yScale)).toEqual([40, 70])
        // (bounds that don't include the value)
        expect(extentOf([datumOf(10, 50, {lower: 60, upper: 80})], yScale)).toEqual([50, 80])
    })

    it('should ignore the lower ends that a log axis can not show', () => {
        expect(extentOf([datumOf(10, 10, 20)], d3.scaleLog([1, 100], [100, 0]))).toEqual([10, 30])
    })
})

describe('capWidthFor', () => {
    const every = (distance: number) => [Array.from({length: 5}, (_, i) => span(i * distance, 60, 40))]

    it('should be the requested width when there is room, or only one point', () => {
        expect(capWidthFor(every(20), 6, 1)).toBe(6)
        expect(capWidthFor([[span(10, 60, 40)]], 6, 1)).toBe(6)
    })

    it('should shrink, and then disappear, as the points get closer together', () => {
        expect(capWidthFor(every(6), 6, 1)).toBe(4)
        expect(capWidthFor(every(2), 6, 1)).toBe(0)
    })

    it('should be 0 when no caps are wanted', () => {
        expect(capWidthFor(every(20), 0, 1)).toBe(0)
    })
})

describe('drawErrorBars', () => {
    it('should draw a bar with caps at each point, in one stroke', () => {
        const {context, drawn} = fakeContext()
        drawErrorBars(context, [[span(10, 60, 40)], [span(50, 70, 30)]], 'red', 2, 6)
        expect(drawn).toEqual([{
            kind: 'stroke', color: 'red', alpha: 1, lineWidth: 2,
            path: [
                'M10,60', 'L10,40', 'M7,60', 'L13,60', 'M7,40', 'L13,40',
                'M50,70', 'L50,30', 'M47,70', 'L53,70', 'M47,30', 'L53,30',
            ]
        }])
    })

    it('should draw only the bars without caps, and nothing without errors', () => {
        const {context, drawn} = fakeContext()
        drawErrorBars(context, [], 'red', 1, 6)
        expect(drawn).toEqual([])
        drawErrorBars(context, [[span(10, 60, 40)]], 'red', 1, 0)
        expect(drawn[0].path).toEqual(['M10,60', 'L10,40'])
    })
})

describe('drawErrorArea', () => {
    it('should fill a translucent area for each stretch, and restore the opacity', () => {
        const {context, drawn} = fakeContext()
        const stretches = [[span(0, 60, 40), span(10, 70, 30)], [span(30, 60, 40), span(40, 60, 40)]]
        drawErrorArea(context, stretches, 'blue', 0.2, d3.curveLinear, 1)
        expect(drawn.map(({kind, color, alpha}) => [kind, color, alpha])).toEqual([['fill', 'blue', 0.2], ['fill', 'blue', 0.2]])
        expect(drawn[0].path).toEqual(['M0,40', 'L10,30', 'L10,70', 'L0,60', 'Z'])
        expect(context.globalAlpha).toBe(1)
    })

    it("should follow the line's interpolation", () => {
        const {context, drawn} = fakeContext()
        drawErrorArea(context, [[span(0, 60, 40), span(10, 70, 30)]], 'blue', 0.2, d3.curveStepAfter, 1)
        expect(drawn[0].path.slice(0, 3)).toEqual(['M0,40', 'L10,40', 'L10,30'])
    })

    it('should draw a lone point as a bar', () => {
        const {context, drawn} = fakeContext()
        drawErrorArea(context, [[span(10, 60, 40)]], 'blue', 0.2, d3.curveLinear, 2)
        expect(drawn).toEqual([{kind: 'rect', color: 'blue', alpha: 0.2, lineWidth: 1, path: ['9,40,2,20']}])
    })
})
