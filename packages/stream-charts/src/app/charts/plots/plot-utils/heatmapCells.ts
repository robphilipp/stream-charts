import {quantile} from "d3";
import type {Datum} from "../../series/timeSeries";
import type {Series} from "./plot";
import type {Area} from "./emptyCells";

/*
    The heatmap's cell arithmetic (see `HeatmapPlot`), apart from React and the canvas.

    Each datum is a cell: its `y` is the cell's value, and its `x` is the *end* of the cell, which starts
    where the row's previous cell ends.
 */

/**
 * Where the heatmaps come in the chart's drawing order: just before the axes (which are at 0). Their
 * cells fill the plot right up to its edges, which the axes' lines are centered on, so drawn after the
 * axes, they would cover the inner half of the lines.
 */
export const HEATMAP_Z_INDEX = -1

/**
 * The duration of a cell: the time since the row's previous datum
 * @param data The row's data, in time order
 * @param index The index of the cell's datum
 * @param first The duration of the row's first cell, which has no previous datum. Defaults to the
 * gap to the next datum (or 0, when the row has only one).
 * @return The cell's duration
 */
export function cellSpan(data: Series<Datum>, index: number, first?: number): number {
    if (index > 0) return data[index].x - data[index - 1].x
    if (first !== undefined) return first
    return data.length > 1 ? data[1].x - data[0].x : 0
}

/**
 * Finds the first cell that ends at or after a time (binary search)
 * @param data The row's data, in time order
 * @param time The time
 * @return The index of the cell's datum, or the data's length when all the cells end before the time
 */
export function firstVisibleIndex(data: Series<Datum>, time: number): number {
    let low = 0
    let high = data.length
    while (low < high) {
        const mid = (low + high) >>> 1
        if (data[mid].x < time) low = mid + 1
        else high = mid
    }
    return low
}

/**
 * Finds the cell holding a time. A cell doesn't hold its start (that's the end of the previous one),
 * except for the row's first cell, and does hold its end.
 * @param data The row's data, in time order
 * @param time The time
 * @param first The duration of the row's first cell (see {@link cellSpan})
 * @return The index of the cell's datum, or -1 when no cell holds the time
 */
export function cellIndexAt(data: Series<Datum>, time: number, first?: number): number {
    const index = firstVisibleIndex(data, time)
    if (index >= data.length) return -1
    return data[index].x - cellSpan(data, index, first) <= time ? index : -1
}

/**
 * The cells of a row that fall in a time interval. Each cell starts where the one before it ends.
 */
export interface VisibleCells {
    /** The cells' data (a plain array, as the plot reads every one of them on every repaint) */
    data: Array<Datum>
    /** The time at which the first of the cells starts */
    start: number
}

/**
 * Copies out the cells that fall (at least partly) in a time interval. The series' data is a
 * `FastShiftArray`, and each index into one goes through a proxy, which is slow when there are
 * hundreds of thousands of them for each repaint. Copying the visible stretch goes through it only
 * for the binary searches.
 * @param data The row's data, in time order
 * @param start The start of the time interval
 * @param end The end of the time interval
 * @param first The duration of the row's first cell (see {@link cellSpan})
 * @return The visible cells (empty when there are none)
 */
export function visibleCells(data: Series<Datum>, start: number, end: number, first?: number): VisibleCells {
    const from = firstVisibleIndex(data, start)
    if (from >= data.length) return {data: [], start}

    const startOfFirst = data[from].x - cellSpan(data, from, first)
    if (startOfFirst > end) return {data: [], start: startOfFirst}

    // (the last visible cell is the first one that ends at or after the interval's end)
    const to = Math.min(data.length, firstVisibleIndex(data, end) + 1)
    const visible = data.slice(from, to)
    return {data: Array.isArray(visible) ? visible : visible.toArray(), start: startOfFirst}
}

/**
 * The color level of a value
 * @param value The value
 * @param bottom The value at the bottom of the colors
 * @param top The value at the top of the colors
 * @param levels The number of color levels
 * @return The level, from 0 to `levels` - 1 (the end levels for values outside the range)
 */
export function colorLevel(value: number, bottom: number, top: number, levels: number): number {
    if (levels <= 1 || !(top > bottom)) return Math.max(0, levels - 1)
    const level = Math.floor(((value - bottom) / (top - bottom)) * levels)
    return Math.min(levels - 1, Math.max(0, level))
}

/**
 * A row of the heatmap to draw
 */
export interface HeatmapRow {
    /** The row's visible cells */
    cells: VisibleCells
    /** Maps a time to its x-coordinate */
    xOf: (time: number) => number
    /** The y-coordinate of the row's top */
    y: number
    /** The row's height */
    height: number
}

/**
 * Moves a row's edges to the nearest device pixels, so that the neighboring rows meet without a
 * (blended) seam between them
 * @param top The y-coordinate of the row's top
 * @param height The row's height
 * @param pixelRatio The number of device pixels for each (CSS) pixel
 * @return The row's top and height, which is at least one device pixel
 */
export function snappedRow(top: number, height: number, pixelRatio: number): {y: number, height: number} {
    const first = Math.round(top * pixelRatio)
    const last = Math.max(first + 1, Math.round((top + height) * pixelRatio))
    return {y: first / pixelRatio, height: (last - first) / pixelRatio}
}

/**
 * Lays out the cells' rectangles, grouped by color, so that the fill style is set only once for each
 * color. Cells whose value isn't finite (e.g. `NaN`, for a missing value) are left out.
 * @param rows The rows to draw
 * @param range The values at the bottom and top of the colors
 * @param levels The number of color levels
 * @return For each color level, its rectangles, flattened: x, y, width, height, x, y, ...
 */
export function cellRectangles(
    rows: Array<HeatmapRow>,
    [bottom, top]: [bottom: number, top: number],
    levels: number
): Array<Array<number>> {
    const rectangles: Array<Array<number>> = Array.from({length: levels}, () => [])
    for (const {cells, xOf, y, height} of rows) {
        let x0 = xOf(cells.start)
        for (const datum of cells.data) {
            const x1 = xOf(datum.x)
            if (Number.isFinite(datum.y)) {
                // (a hair wider, so that neighboring cells don't leave a seam)
                rectangles[colorLevel(datum.y, bottom, top, levels)].push(x0, y, Math.max(1, x1 - x0 + 0.5), height)
            }
            x0 = x1
        }
    }
    return rectangles
}

/**
 * Lays out the cells whose value isn't finite (e.g. `NaN`, for a missing value). Neighboring ones in a row share
 * a single area.
 * @param rows The rows to draw
 * @return The areas
 */
export function missingAreas(rows: Array<HeatmapRow>): Array<Area> {
    const areas: Array<Area> = []
    for (const {cells, xOf, y, height} of rows) {
        let x0 = xOf(cells.start)
        // where the current stretch of missing cells starts
        let from: number | undefined
        const endStretch = (): void => {
            if (from !== undefined) areas.push([from, y, Math.max(1, x0 - from), height])
            from = undefined
        }
        for (const datum of cells.data) {
            if (Number.isFinite(datum.y)) endStretch()
            else from ??= x0
            x0 = xOf(datum.x)
        }
        endStretch()
    }
    return areas
}

/**
 * The finite values of the rows' visible cells
 * @param rows The rows
 * @return The values
 */
export function finiteValuesOf(rows: Array<Pick<HeatmapRow, 'cells'>>): Array<number> {
    const values: Array<number> = []
    for (const {cells} of rows) {
        for (const {y} of cells.data) {
            if (Number.isFinite(y)) values.push(y)
        }
    }
    return values
}

/**
 * A percentile of some values, by nearest rank
 * @param values The values (in any order)
 * @param p The percentile, from 0 to 1
 * @return The percentile, or `undefined` when there are no values
 */
export function percentile(values: Array<number>, p: number): number | undefined {
    if (values.length < 2) return values[0]
    const rank = Math.min(values.length - 1, Math.max(0, Math.ceil(p * values.length) - 1))
    // (d3's quantile selects the value, rather than sorting them all, which is a good deal faster)
    return quantile(values, rank / (values.length - 1))
}

/**
 * The automatic top of the colors after one more repaint. It jumps up to a higher target at once (so
 * that new high values are never cut off), and eases down to a lower one (so that the colors don't
 * flicker as cells scroll out of view).
 * @param previous The top at the previous repaint (`undefined` for the first)
 * @param target The top that suits the visible values (`undefined` when there are none)
 * @param [ease=0.05] The fraction of the way down to the target to go
 * @return The top, which is the target itself once it's within 0.1% of it
 */
export function smoothedTop(previous: number | undefined, target: number | undefined, ease: number = 0.05): number {
    if (target === undefined || !Number.isFinite(target)) return previous ?? 1
    if (previous === undefined || target >= previous) return target
    const next = previous + (target - previous) * ease
    return next - target <= 1e-3 * Math.abs(previous) ? target : next
}
