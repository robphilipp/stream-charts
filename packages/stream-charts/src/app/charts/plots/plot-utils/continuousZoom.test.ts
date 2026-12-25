import {scaleLinear, scaleLog} from "d3";
import {AxisInterval} from "../../axes/AxisInterval";
import {pannedDomain, zoomedDomain} from "./continuousZoom";

const original = AxisInterval.from(0, 100)
const xScale = (start = 0, end = 100) => scaleLinear().domain([start, end]).range([0, 200])
// (a y-axis starts at the bottom of the plot)
const yScale = (start = 0, end = 100) => scaleLinear().domain([start, end]).range([200, 0])

const expectDomain = (domain: AxisInterval, start: number, end: number) => {
    expect(domain.start).toBeCloseTo(start)
    expect(domain.end).toBeCloseTo(end)
}

describe('zooming a numeric axis', () => {
    it('keeps the value at the mouse in place', () => {
        // (25 is at 50 px on the x-axis, and at 150 px on the y-axis)
        expectDomain(zoomedDomain(xScale(), original, 0.5, 50), 12.5, 62.5)
        expectDomain(zoomedDomain(yScale(), original, 0.5, 150), 12.5, 62.5)
    })

    it('stays within the original domain when zooming out', () => {
        expectDomain(zoomedDomain(xScale(0, 50), original, 1.5, 200), 0, 75)
        expectDomain(zoomedDomain(yScale(60, 90), original, 2, 100), 40, 100)
        expect(zoomedDomain(xScale(20, 80), original, 4, 10).asTuple()).toEqual([0, 100])
    })

    it('works for a logarithmic axis', () => {
        const scale = scaleLog().domain([1, 10_000]).range([0, 200])
        expectDomain(zoomedDomain(scale, AxisInterval.from(1, 10_000), 0.5, 100), 10, 1000)
    })
})

describe('panning a numeric axis', () => {
    it('follows the mouse', () => {
        expectDomain(pannedDomain(xScale(20, 70), original, 40), 10, 60)
        expectDomain(pannedDomain(yScale(20, 70), original, 40), 30, 80)
    })

    it('stops exactly at the ends of the original domain', () => {
        expect(pannedDomain(xScale(20, 70), original, 5000).asTuple()).toEqual([0, expect.closeTo(50)])
        expect(pannedDomain(xScale(20, 70), original, -5000).asTuple()).toEqual([expect.closeTo(50), 100])
        expect(pannedDomain(xScale(), original, 30).asTuple()).toEqual([0, 100])
    })
})
