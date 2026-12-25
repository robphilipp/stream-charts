import type {ScaleBand} from "d3";
import type {OrdinalDatum} from "../../series/ordinalSeries";
import {colorLevel, percentile, smoothedTop, snappedRow} from "./heatmapCells";

/*
    The cell arithmetic of a heatmap whose x- and y-axes are both categories (see
    `HeatmapPlotOrdinal2D`), apart from React and the canvas. (The rest it shares with the time
    heatmap: see `heatmapCells.ts`.)
 */

/**
 * Where a category (a column or row of cells) is on the plot
 */
export interface Band {
    /** The category */
    category: string
    /** The coordinate of the category's left (x-axis) or top (y-axis) edge */
    start: number
    /** The category's width (x-axis) or height (y-axis) */
    size: number
}

/**
 * The categories that are (at least partly) on screen, with their edges moved to the nearest device
 * pixels, so that neighboring cells meet without a seam between them
 * @param scale The axis' scale
 * @param extent The width (x-axis) or height (y-axis) of the plot
 * @param pixelRatio The number of device pixels for each (CSS) pixel
 * @return The categories' places, in the axis' order
 */
export function visibleBands(scale: ScaleBand<string>, extent: number, pixelRatio: number): Array<Band> {
    const bands: Array<Band> = []
    const bandwidth = scale.bandwidth()
    scale.domain().forEach(category => {
        const start = scale(category)
        if (start === undefined || start + bandwidth <= 0 || start >= extent) return
        const {y, height} = snappedRow(start, bandwidth, pixelRatio)
        bands.push({category, start: y, size: height})
    })
    return bands
}

/**
 * Finds the category at a coordinate
 * @param bands The categories' places
 * @param position The coordinate
 * @return The category's place, or `undefined` when there's no category there
 */
export function bandAt(bands: Array<Band>, position: number): Band | undefined {
    return bands.find(({start, size}) => position >= start && position < start + size)
}

/**
 * A row of the heatmap to draw
 */
export interface OrdinalRow {
    /** The row's place on the y-axis */
    band: Band
    /** The visible columns, by their x-category */
    columns: Map<string, Band>
    /** The row's values (in any order) */
    cells: Array<OrdinalDatum>
}

/**
 * The finite values of the visible cells
 * @param rows The visible rows
 * @return The values
 */
export function visibleValuesOf(rows: Array<Pick<OrdinalRow, 'columns' | 'cells'>>): Array<number> {
    const values: Array<number> = []
    for (const {columns, cells} of rows) {
        for (const {ordinal, value} of cells) {
            if (Number.isFinite(value) && columns.has(ordinal)) values.push(value)
        }
    }
    return values
}

/**
 * The rows' values, by the index of their y-category, and then of their x-category. It holds the cells that
 * are off the screen, too, because those next to the plot's edges count for the ones on the edges.
 * @param rows The rows: each with its y-category, and its cells
 * @param xCategories The categories of the x-axis
 * @param yCategories The categories of the y-axis
 * @return The cells
 */
export function cellsByIndex(
    rows: Array<{category: string, cells: Array<OrdinalDatum>}>,
    xCategories: Array<string>,
    yCategories: Array<string>
): Map<number, Map<number, OrdinalDatum>> {
    const columnIndexes = new Map(xCategories.map((category, i) => [category, i]))
    const rowIndexes = new Map(yCategories.map((category, i) => [category, i]))
    const indexed = new Map<number, Map<number, OrdinalDatum>>()
    rows.forEach(({category, cells}) => {
        const row = rowIndexes.get(category)
        if (row === undefined) return
        const columns = new Map<number, OrdinalDatum>()
        cells.forEach(cell => {
            const column = columnIndexes.get(cell.ordinal)
            if (column !== undefined) columns.set(column, cell)
        })
        indexed.set(row, columns)
    })
    return indexed
}

/**
 * Lays out the visible cells' rectangles, grouped by color, so that the fill style is set only once
 * for each color. Cells whose value isn't finite (e.g. `NaN`, for a missing value) are left out.
 * @param rows The visible rows
 * @param range The values at the bottom and top of the colors
 * @param levels The number of color levels
 * @return For each color level, its rectangles, flattened: x, y, width, height, x, y, ...
 */
export function ordinalCellRectangles(
    rows: Array<OrdinalRow>,
    [bottom, top]: [bottom: number, top: number],
    levels: number
): Array<Array<number>> {
    const rectangles: Array<Array<number>> = Array.from({length: levels}, () => [])
    for (const {band, columns, cells} of rows) {
        for (const {ordinal, value} of cells) {
            const column = columns.get(ordinal)
            if (column === undefined || !Number.isFinite(value)) continue
            rectangles[colorLevel(value, bottom, top, levels)].push(column.start, band.start, column.size, band.size)
        }
    }
    return rectangles
}

/**
 * The automatic range of the colors after one more repaint. It always includes 0, and spans the values
 * up to a percentile of them (and, when some are negative, down to the opposite percentile). Each end
 * moves out to new extremes at once, and eases back in (see {@link smoothedTop}).
 * @param previous The range at the previous repaint (`undefined` for the first)
 * @param values The visible values
 * @param p The percentile, from 0 to 1
 * @return The range, and whether it has settled (it's no longer easing towards the values' range)
 */
export function automaticRange(
    previous: [bottom: number, top: number] | undefined,
    values: Array<number>,
    p: number
): {range: [bottom: number, top: number], settled: boolean} {
    const high = percentile(values, p)
    const low = percentile(values, 1 - p)
    if (high === undefined || low === undefined) return {range: previous ?? [0, 1], settled: true}

    const targetTop = Math.max(0, high)
    const targetBottom = Math.min(0, low)
    const top = smoothedTop(previous?.[1], targetTop)
    // (the bottom is the top of the negated values; adding 0 turns a -0 into a 0)
    const bottom = -smoothedTop(previous === undefined ? undefined : -previous[0], -targetBottom) + 0
    return {range: [bottom, top], settled: top === targetTop && bottom === targetBottom}
}
