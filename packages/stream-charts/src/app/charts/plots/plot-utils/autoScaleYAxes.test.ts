import * as d3 from "d3";
import {Optional} from "result-fn";
import type {BaseAxis} from "../../axes/axes";
import {type AutoScale, isInTransit} from "../../axes/autoScale";
import {ContinuousAxisRange} from "../../axes/ContinuousAxisRange";
import {type AutoScaleAxes, fitAutoScaledYAxes} from "./autoScaleYAxes";

describe('fitAutoScaledYAxes', () => {
    const autoScale: AutoScale = {domain: [0, 10], min: -Infinity, max: Infinity, padding: 0, tightenDelay: 1000}

    // a y-axis, and what it would report through its `onAutoScale` (see `ContinuousAxis`)
    const chart = (settings: AutoScale | undefined) => {
        const axis = {axisId: 'y', scale: d3.scaleLinear().domain([0, 100]), autoScale: settings}
        const reported: Array<[number, number]> = []
        const axes: AutoScaleAxes = {
            yAxes: new Map([['y', axis as unknown as BaseAxis]]),
            axisRangeFor: () => Optional.of(ContinuousAxisRange.from(0, 100)),
            updateAxisRanges: ranges => {
                const domain = ranges.get('y')!.current.asTuple()
                axis.scale.domain(domain)
                if (!isInTransit(axis)) reported.push(domain)
            }
        }
        let time = 0
        const run = (duration: number, extent: [number, number] | undefined, running = true): Array<number> => {
            for (const end = time + duration; time < end; time += 16) {
                fitAutoScaledYAxes(new Map(extent === undefined ? [] : [['y', extent]]), axes, running, time)
            }
            return axis.scale.domain()
        }
        return {run, reported}
    }

    it('reports where the axis ends up, and not the steps along the way', () => {
        const {run, reported} = chart(autoScale)
        expect(run(4000, [2, 5])).toEqual([0, 10])
        expect(reported).toEqual([[0, 10]])
    })

    it('reports growing at once', () => {
        const {run, reported} = chart(autoScale)
        run(16, [2, 190])
        expect(reported).toEqual([[0, 190]])
    })

    it("doesn't tighten while the chart is paused, but still grows", () => {
        const {run} = chart(autoScale)
        expect(run(5000, [2, 5], false)).toEqual([0, 100])
        expect(run(16, [2, 190], false)).toEqual([0, 190])
    })

    it('stops, and reports where it is, when the chart is paused, or has no data, on the way', () => {
        ([[[2, 5], false], [undefined, true]] as Array<[[number, number] | undefined, boolean]>).forEach(([extent, running]) => {
            const {run, reported} = chart(autoScale)
            const partWay = run(1150, [2, 5])
            expect(partWay[1]).toBeLessThan(100)
            expect(partWay[1]).toBeGreaterThan(10)
            expect(reported).toEqual([])
            expect(run(3000, extent, running)).toEqual(partWay)
            expect(reported).toEqual([partWay])
        })
    })

    it("leaves an axis that doesn't tighten, or doesn't auto-scale, as it is", () => {
        expect(chart({...autoScale, tightenDelay: undefined}).run(5000, [2, 5])).toEqual([0, 100])
        expect(chart(undefined).run(5000, [2, 500])).toEqual([0, 100])
    })
})
