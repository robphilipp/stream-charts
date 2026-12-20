import {
    cellIndexAt, cellSpan, colorLevel, firstVisibleIndex, percentile, smoothedTop,
} from "./heatmapCells"

const row = [{x: 50, y: 1}, {x: 100, y: 2}, {x: 150, y: 3}, {x: 250, y: 4}]

describe("heatmap cells", () => {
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

    it("clamps color levels to the range", () => {
        expect(colorLevel(-5, 0, 10, 64)).toBe(0)
        expect(colorLevel(0, 0, 10, 64)).toBe(0)
        expect(colorLevel(5, 0, 10, 64)).toBe(32)
        expect(colorLevel(10, 0, 10, 64)).toBe(63)
        expect(colorLevel(99, 0, 10, 64)).toBe(63)
        expect(colorLevel(3, 5, 5, 8)).toBe(7)
    })

    it("takes nearest-rank percentiles", () => {
        const values = Array.from({length: 100}, (_, i) => i + 1)
        expect(percentile(values, 0.99)).toBe(99)
        expect(percentile(values, 1)).toBe(100)
        expect(percentile([3, 1, 2], 0.5)).toBe(2)
        expect(percentile([], 0.9)).toBeUndefined()
    })

    it("jumps up to a higher top at once and eases down to a lower one", () => {
        expect(smoothedTop(undefined, 10)).toBe(10)
        expect(smoothedTop(10, 20)).toBe(20)
        expect(smoothedTop(20, 10, 0.1)).toBeCloseTo(19)
        expect(smoothedTop(20, undefined)).toBe(20)
        expect(smoothedTop(undefined, undefined)).toBe(1)
    })
})
