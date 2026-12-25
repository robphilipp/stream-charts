import {
    cellRectangles,
    colorLevel,
    type HeatmapRow,
    missingAreas,
    percentile,
    smoothedTop,
    snappedRow,
    visibleCellValues,
} from "./heatmapCells";

describe("heatmap cells' rectangles", () => {
    // (bins of 50)
    const rowOf = (values: Array<number>, y = 0, missing: Array<[number, number]> = []): HeatmapRow => ({
        visible: {cells: values.map((value, i) => ({start: 50 * i, end: 50 * (i + 1), value, count: 1})), missing},
        xOf: time => time * 2, y, height: 10
    })

    it("groups the cells by color level", () => {
        expect(cellRectangles([rowOf([1, 2]), rowOf([1], 12)], [0, 4], 4)).toEqual([
            [],
            [0, 0, 100.5, 10, 0, 12, 100.5, 10],
            [100, 0, 100.5, 10],
            [],
        ])
    })

    it("places the stretches without a value", () => {
        expect(missingAreas([rowOf([1], 5, [[50, 150], [200, 250]]), rowOf([1])])).toEqual([[100, 5, 200, 10], [400, 5, 100, 10]])
    })

    it("draws cells narrower than a pixel one pixel wide", () => {
        const row = {...rowOf([0], 0, [[50, 100]]), xOf: (time: number) => time / 1000}
        expect(cellRectangles([row], [0, 1], 1)[0][2]).toBe(1)
        expect(missingAreas([row])[0][2]).toBe(1)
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

    it("collects the values of all the rows", () => {
        expect(visibleCellValues([rowOf([1, 5]), rowOf([]), rowOf([3])])).toEqual([1, 5, 3])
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
