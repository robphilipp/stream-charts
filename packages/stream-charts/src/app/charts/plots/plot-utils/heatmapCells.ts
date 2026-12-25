import {quantile} from "d3";
import type {Area} from "./emptyCells";
import type {VisibleRow} from "./timeCells";

/*
    The heatmap's cell arithmetic (see `HeatmapPlot`), apart from React and the canvas. (For how the points are
    put into the cells, see `timeCells.ts`.)
 */

/**
 * Where the heatmaps come in the chart's drawing order: just before the axes (which are at 0). Their
 * cells fill the plot right up to its edges, which the axes' lines are centered on, so drawn after the
 * axes, they would cover the inner half of the lines.
 */
export const HEATMAP_Z_INDEX = -1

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
    /** The row's visible cells, and the stretches without a value */
    visible: VisibleRow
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
 * Lays out the cells' rectangles, grouped by color, so that the fill style is set only once for each color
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
    for (const {visible, xOf, y, height} of rows) {
        for (const {start, end, value} of visible.cells) {
            const x = xOf(start)
            // (a hair wider, so that neighboring cells don't leave a seam)
            rectangles[colorLevel(value, bottom, top, levels)].push(x, y, Math.max(1, xOf(end) - x + 0.5), height)
        }
    }
    return rectangles
}

/**
 * Lays out the stretches without a value
 * @param rows The rows to draw
 * @return The areas
 */
export const missingAreas = (rows: Array<HeatmapRow>): Array<Area> =>
    rows.flatMap(({visible, xOf, y, height}) => visible.missing.map(([start, end]): Area => {
        const x = xOf(start)
        return [x, y, Math.max(1, xOf(end) - x), height]
    }))

/**
 * The values of the rows' visible cells
 * @param rows The rows
 * @return The values
 */
export const visibleCellValues = (rows: Array<Pick<HeatmapRow, 'visible'>>): Array<number> =>
    rows.flatMap(({visible}) => visible.cells.map(({value}) => value))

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
