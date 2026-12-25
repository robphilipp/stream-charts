import type {ScaleContinuousNumeric} from "d3";
import type {Continuous2DDatum} from "../../series/continuous2DSeries";
import {addTo, type Aggregation, aggregateOf, binIndexOf, newTally, type Tally} from "./aggregation";
import {colorLevel} from "./heatmapCells";

/*
    Puts points on a surface into the cells of a grid, and lays the cells out on the plot (see
    `HeatmapPlotContinuous2D`), apart from React and the canvas.
 */

/**
 * A cell of the grid. A point on the edge between two cells is in the one with the higher coordinates.
 */
export interface GridCell {
    /** The start and end of the cell's x-bin */
    readonly x: readonly [start: number, end: number]
    /** The start and end of the cell's y-bin */
    readonly y: readonly [start: number, end: number]
    /** The cell's value: the aggregate of its points */
    readonly value: number
    /** The number of points in the cell */
    readonly count: number
    /** The time of the cell's latest point */
    readonly time: number
}

/**
 * The cells that have points in them, by the index of their y-bin, and then of their x-bin
 */
export type PointGrid = Map<number, Map<number, GridCell>>

/**
 * Puts points into the cells of a grid, and aggregates each cell's points into its value. Points whose
 * coordinates aren't finite are left out.
 * @param series The points (of each series: they share the grid)
 * @param xBinSize The width of the cells
 * @param yBinSize The height of the cells
 * @param aggregation How a cell's points are turned into its value
 * @return The cells that have points in them
 */
export function pointGridOf(
    series: Array<ReadonlyArray<Continuous2DDatum>>,
    xBinSize: number,
    yBinSize: number,
    aggregation: Aggregation<Continuous2DDatum>
): PointGrid {
    const tallies = new Map<number, Map<number, Tally<Continuous2DDatum>>>()
    for (const points of series) {
        for (const point of points) {
            if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) continue
            const row = binIndexOf(point.y, yBinSize)
            const column = binIndexOf(point.x, xBinSize)
            let cells = tallies.get(row)
            if (cells === undefined) {
                cells = new Map()
                tallies.set(row, cells)
            }
            let tally = cells.get(column)
            if (tally === undefined) {
                tally = newTally(aggregation)
                cells.set(column, tally)
            }
            addTo(tally, point, point.time, point.value)
        }
    }

    return new Map(Array.from(tallies, ([row, cells]) => [
        row,
        new Map(Array.from(cells, ([column, tally]) => [column, {
            x: [column * xBinSize, (column + 1) * xBinSize],
            y: [row * yBinSize, (row + 1) * yBinSize],
            value: aggregateOf(tally, aggregation),
            count: tally.count,
            time: tally.time,
        }]))
    ]))
}

/**
 * A cell's place on the plot
 */
export interface PlacedCell {
    cell: GridCell
    x: number
    y: number
    width: number
    height: number
}

/**
 * Lays out the cells that are (at least partly) on screen and have a (finite) value. Their edges are moved
 * to the nearest device pixels, so that neighboring cells meet without a seam between them.
 * @param grid The grid
 * @param xScale The x-axis' scale
 * @param yScale The y-axis' scale
 * @param width The plot's width
 * @param height The plot's height
 * @param pixelRatio The number of device pixels for each (CSS) pixel
 * @return The cells' places
 */
export function placedCells(
    grid: PointGrid,
    xScale: ScaleContinuousNumeric<number, number>,
    yScale: ScaleContinuousNumeric<number, number>,
    width: number,
    height: number,
    pixelRatio: number
): Array<PlacedCell> {
    // where a bin is on its axis (`undefined` when it's off the screen, or has no place on it, such as a
    // negative number on a log axis)
    const placeOf = (
        scale: ScaleContinuousNumeric<number, number>,
        [start, end]: GridCell['x'],
        extent: number
    ): [start: number, size: number] | undefined => {
        const a = scale(start)
        const b = scale(end)
        if (!Number.isFinite(a) || !Number.isFinite(b)) return undefined
        const low = Math.min(a, b)
        const high = Math.max(a, b)
        if (high <= 0 || low >= extent) return undefined
        const first = Math.round(low * pixelRatio)
        const last = Math.max(first + 1, Math.round(high * pixelRatio))
        return [first / pixelRatio, (last - first) / pixelRatio]
    }

    const columns = new Map<number, [start: number, size: number] | undefined>()
    const placed: Array<PlacedCell> = []
    grid.forEach(cells => {
        let row: [start: number, size: number] | undefined
        let rowKnown = false
        cells.forEach((cell, column) => {
            if (!rowKnown) {
                row = placeOf(yScale, cell.y, height)
                rowKnown = true
            }
            if (row === undefined || !Number.isFinite(cell.value)) return
            if (!columns.has(column)) columns.set(column, placeOf(xScale, cell.x, width))
            const place = columns.get(column)
            if (place === undefined) return
            placed.push({cell, x: place[0], y: row[0], width: place[1], height: row[1]})
        })
    })
    return placed
}

/**
 * Groups the cells' rectangles by color, so that the fill style is set only once for each color
 * @param cells The cells' places
 * @param range The values at the bottom and top of the colors
 * @param levels The number of color levels
 * @return For each color level, its rectangles, flattened: x, y, width, height, x, y, ...
 */
export function placedCellRectangles(
    cells: Array<PlacedCell>,
    [bottom, top]: [bottom: number, top: number],
    levels: number
): Array<Array<number>> {
    const rectangles: Array<Array<number>> = Array.from({length: levels}, () => [])
    for (const {cell, x, y, width, height} of cells) {
        rectangles[colorLevel(cell.value, bottom, top, levels)].push(x, y, width, height)
    }
    return rectangles
}
