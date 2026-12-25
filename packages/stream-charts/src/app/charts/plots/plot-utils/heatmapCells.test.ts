import {FastShiftArray} from "fast-shift-array";
import type {Datum} from "../../series/timeSeries";
import {
    cellIndexAt,
    cellRectangles,
    cellSpan,
    colorLevel,
    finiteValuesOf,
    firstVisibleIndex,
    type HeatmapRow,
    missingAreas,
    percentile,
    smoothedTop,
    snappedRow,
    visibleCells,
} from "./heatmapCells";

const data: Array<Datum> = [{x: 50, y: 1}, {x: 100, y: 2}, {x: 150, y: 3}, {x: 250, y: 4}]

// the data of a series, some of whose old data has been dropped (so its first datum isn't the first
// of the underlying array)
function droppedFrom(all: Array<Datum>, count: number): FastShiftArray<Datum> {
    const array = FastShiftArray.fromArray(all.slice())
    for (let i = 0; i < count; i++) array.shift()
    return array
}

describe.each([
    ['a plain array', data],
    ['a FastShiftArray', FastShiftArray.fromArray(data.slice())],
    ['a FastShiftArray with dropped data', droppedFrom([{x: 0, y: 9}, {x: 1, y: 9}, ...data], 2)],
])("heatmap cells of %s", (_, row) => {
    it("spans each cell from the previous datum, the first from the next gap or the given duration", () => {
        expect(cellSpan(row, 0)).toBe(50)
        expect(cellSpan(row, 0, 20)).toBe(20)
        expect(cellSpan(row, 3)).toBe(100)
        expect(cellSpan([{x: 5, y: 1}], 0)).toBe(0)
    })

    it("finds the first cell that ends at or after a time", () => {
        expect(firstVisibleIndex(row, 0)).toBe(0)
        expect(firstVisibleIndex(row, 100)).toBe(1)
        expect(firstVisibleIndex(row, 101)).toBe(2)
        expect(firstVisibleIndex(row, 300)).toBe(4)
    })

    it("finds the cell holding a time: start exclusive, end inclusive", () => {
        expect(cellIndexAt(row, 0)).toBe(0)
        expect(cellIndexAt(row, -1)).toBe(-1)
        expect(cellIndexAt(row, 100)).toBe(1)
        expect(cellIndexAt(row, 200)).toBe(3)
        expect(cellIndexAt(row, 251)).toBe(-1)
        expect(cellIndexAt(row, 40, 20)).toBe(0)
        expect(cellIndexAt(row, 20, 20)).toBe(-1)
    })

    it("copies out the cells that are at least partly in an interval, as a plain array", () => {
        const visible = visibleCells(row, 120, 160)
        expect(Array.isArray(visible.data)).toBe(true)
        // (the last cell, from 150 to 250, is partly in the interval)
        expect(visible).toEqual({data: data.slice(2), start: 100})

        expect(visibleCells(row, 0, 1000)).toEqual({data, start: 0})
        expect(visibleCells(row, 60, 90)).toEqual({data: [data[1]], start: 50})
    })

    it("has no visible cells when the interval is before or after them all", () => {
        expect(visibleCells(row, 251, 500).data).toEqual([])
        expect(visibleCells(row, -100, -1).data).toEqual([])
        expect(visibleCells([], 0, 100).data).toEqual([])
    })
})

describe("heatmap cells' rectangles", () => {
    const rowOf = (cells: Array<Datum>, y = 0): HeatmapRow =>
        ({cells: {data: cells, start: 0}, xOf: time => time * 2, y, height: 10})

    it("groups the cells by color level, each from the end of the one before it", () => {
        const rectangles = cellRectangles([rowOf(data.slice(0, 2)), rowOf([{x: 100, y: 1}], 12)], [0, 4], 4)
        expect(rectangles).toEqual([
            [],
            // the cells valued 1: 0 to 50 in the first row, and 0 to 100 in the second
            [0, 0, 100.5, 10, 0, 12, 200.5, 10],
            // the cell valued 2: 50 to 100 in the first row
            [100, 0, 100.5, 10],
            [],
        ])
    })

    it("leaves a gap for a missing value, without stretching the next cell over it", () => {
        const rectangles = cellRectangles([rowOf([{x: 50, y: 0}, {x: 100, y: NaN}, {x: 150, y: 0}])], [0, 1], 1)
        expect(rectangles).toEqual([[0, 0, 100.5, 10, 200, 0, 100.5, 10]])
    })

    it("finds the areas of the missing values, but not before the first cell or after the last", () => {
        const cells = [1, NaN, NaN, 2, NaN, 3].map((y, i) => ({x: 10 * (i + 1), y}))
        const row = {cells: {data: cells, start: 0}, xOf: (time: number) => 2 * time, y: 5, height: 8}
        expect(missingAreas([row])).toEqual([[20, 5, 40, 8], [80, 5, 20, 8]])
        expect(missingAreas([{...row, cells: {data: [{x: 10, y: NaN}], start: 0}}])).toEqual([[0, 5, 20, 8]])
        expect(missingAreas([{...row, cells: {data: cells.slice(0, 1), start: 0}}])).toEqual([])
    })

    it("draws cells narrower than a pixel one pixel wide", () => {
        const row = {...rowOf([{x: 50, y: 0}]), xOf: (time: number) => time / 1000}
        expect(cellRectangles([row], [0, 1], 1)[0][2]).toBe(1)
    })

    it("snaps the rows to device pixels, so that neighboring rows meet", () => {
        const height = 14.6
        const rows = Array.from({length: 10}, (_, row) => snappedRow(row * height, height, 2))
        rows.forEach((row, index) => {
            expect(Number.isInteger(row.y * 2)).toBe(true)
            if (index > 0) expect(rows[index - 1].y + rows[index - 1].height).toBe(row.y)
        })
        // (however many rows there are, each is drawn)
        expect(snappedRow(3.1, 0.01, 1)).toEqual({y: 3, height: 1})
    })

    it("collects only the finite values", () => {
        expect(finiteValuesOf([rowOf([{x: 1, y: 3}, {x: 2, y: NaN}]), rowOf([{x: 1, y: Infinity}, {x: 2, y: 5}])]))
            .toEqual([3, 5])
    })
})

describe("heatmap colors", () => {
    it("clamps color levels to the range", () => {
        expect(colorLevel(-5, 0, 10, 64)).toBe(0)
        expect(colorLevel(0, 0, 10, 64)).toBe(0)
        expect(colorLevel(5, 0, 10, 64)).toBe(32)
        expect(colorLevel(10, 0, 10, 64)).toBe(63)
        expect(colorLevel(99, 0, 10, 64)).toBe(63)
        expect(colorLevel(3, 5, 5, 8)).toBe(7)
    })

    it("takes nearest-rank percentiles, and leaves the values as they were", () => {
        const values = Array.from({length: 100}, (_, i) => 100 - i)
        const before = values.slice()
        expect(percentile(values, 0.99)).toBeCloseTo(99, 9)
        expect(percentile(values, 1)).toBe(100)
        expect(percentile(values, 0)).toBe(1)
        expect(values).toEqual(before)
        expect(percentile([3, 1, 2], 0.5)).toBe(2)
        expect(percentile([7], 0.5)).toBe(7)
        expect(percentile([], 0.9)).toBeUndefined()
    })

    it("jumps up to a higher top at once and eases down to a lower one", () => {
        expect(smoothedTop(undefined, 10)).toBe(10)
        expect(smoothedTop(10, 20)).toBe(20)
        expect(smoothedTop(20, 10, 0.1)).toBeCloseTo(19)
        expect(smoothedTop(20, undefined)).toBe(20)
        expect(smoothedTop(undefined, undefined)).toBe(1)
    })

    it("gets all the way down to a lower top, so that a paused plot stops repainting", () => {
        let top = 100
        let repaints = 0
        while (top > 10 && repaints < 1000) {
            top = smoothedTop(top, 10)
            repaints++
        }
        expect(top).toBe(10)
        expect(repaints).toBeLessThan(200)
        // ...even all the way down to 0
        for (let i = 0; i < 2000 && top > 0; i++) top = smoothedTop(top, 0)
        expect(top).toBeLessThan(1e-9)
    })
})
