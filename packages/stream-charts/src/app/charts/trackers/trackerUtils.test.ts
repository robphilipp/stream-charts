import {scaleBand, scaleLinear} from "d3";
import {AxisLocation, AxisType, type ContinuousNumericAxis, type OrdinalStringAxis} from "../axes/axes";
import type {CanvasContext, DrawFn} from "../d3types";
import type {TrackerAxisUpdate} from "./Tracker";
import {
    axisValueAt,
    defaultTrackerLabelFont,
    defaultTrackerStyle,
    trackerControlInstance,
    TrackerLabelLocation,
} from "./trackerUtils";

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

describe('the tracker', () => {
    // (different margins on each side, so that mixing them up shows)
    const margin = {top: 10, right: 20, bottom: 30, left: 40}
    const plotDimensions = {width: 200, height: 100}

    // moves the mouse over a chart with a tracker on the axis, and returns the label's text and the update
    function track(axisLocation: AxisLocation, axis: ContinuousNumericAxis, x: number, y: number): {
        labels: Array<string>
        update: TrackerAxisUpdate | undefined
    } {
        const labels: Array<string> = []
        let update: TrackerAxisUpdate | undefined
        let draw: DrawFn = () => undefined
        const listeners = new Map<string, (event: MouseEvent) => void>()
        const context2D = {
            ...Object.fromEntries(
                ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill', 'roundRect']
                    .map(name => [name, () => undefined])
            ),
            measureText: () => ({width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2}),
            fillText: (text: string) => labels.push(text),
        }
        const cc = {
            context2D,
            canvas: {
                clientWidth: 260,
                clientHeight: 140,
                getBoundingClientRect: () => ({left: 0, top: 0, width: 260, height: 140}),
                addEventListener: (name: string, listener: (event: MouseEvent) => void) => listeners.set(name, listener),
                removeEventListener: () => undefined,
            },
            register: (_id: string, drawFn: DrawFn) => {
                draw = drawFn
            },
            unregister: () => undefined,
            requestRedraw: () => undefined,
        } as unknown as CanvasContext

        trackerControlInstance(
            cc, 1, plotDimensions, margin, defaultTrackerStyle, defaultTrackerLabelFont,
            new Map([[axis, (value: number) => value.toFixed(1)]]), TrackerLabelLocation.ByAxis,
            latest => {
                update = latest
            },
            axisLocation, 'white'
        )
        listeners.get('mousemove')!({clientX: x, clientY: y} as MouseEvent)
        draw(cc)
        return {labels, update}
    }

    const axisOf = (location: AxisLocation, range: [number, number]): ContinuousNumericAxis => ({
        axisId: 'axis',
        axisType: AxisType.ContinuousNumeric,
        location,
        scale: scaleLinear().domain([0, 10]).range(range)
    } as ContinuousNumericAxis)

    it.each([AxisLocation.Left, AxisLocation.Right])('reports the value its label shows, on a y-axis (%s)', location => {
        // (a quarter of the way down the plot)
        const {labels, update} = track(location, axisOf(location, [100, 0]), 140, margin.top + 25)
        expect(labels).toEqual(['7.5'])
        expect(update?.get('axis')).toEqual({x: 7.5, axisLocation: location})
    })

    it('reports the value its label shows, on an x-axis', () => {
        const {labels, update} = track(AxisLocation.Bottom, axisOf(AxisLocation.Bottom, [0, 200]), margin.left + 50, 60)
        expect(labels).toEqual(['2.5'])
        expect(update?.get('axis')).toEqual({x: 2.5, axisLocation: AxisLocation.Bottom})
    })
})
