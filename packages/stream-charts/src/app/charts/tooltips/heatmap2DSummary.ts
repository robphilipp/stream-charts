import {type Sparkline, sparklineFor} from "./tooltipUtils";
import {formatNumber} from "../utils";

/*
    What the tooltips of the 2D heatmaps have in common: the hovered cell's place and value, how its row
    and column compare, and a sparkline of its row.
 */

// the size of the tooltip's sparkline (of the row's values)
export const SPARKLINE_WIDTH = 180
export const SPARKLINE_HEIGHT = 36

export interface Summary {
    mean: number
    max: number
}

/**
 * What the tooltip shows about the hovered cell
 */
export interface CellSummary {
    /** The cell's value */
    value: number
    row: Summary | undefined
    column: Summary | undefined
    /** The row's values, along the x-axis, with the cell marked */
    sparkline: Sparkline | undefined
}

/**
 * Summarizes the hovered cell, and its row and column
 * @param value The cell's value
 * @param row The row's values, in the order of the x-axis, each with its place on it
 * @param column The column's values
 * @param place The cell's place on the x-axis (`undefined` when it isn't one of the row's values)
 * @return The summary
 */
export function cellSummaryOf(
    value: number,
    row: Array<{place: number, value: number}>,
    column: Array<number>,
    place: number | undefined
): CellSummary {
    return {
        value,
        row: summaryOf(row.map(cell => cell.value)),
        column: summaryOf(column),
        // (the sparkline runs along the x-axis, so the places on it stand in for the times)
        sparkline: sparklineFor(
            row.map(cell => ({time: cell.place, value: cell.value})),
            SPARKLINE_WIDTH, SPARKLINE_HEIGHT, 2, undefined, place
        ),
    }
}

/**
 * @return The labels and values of the row's and column's mean and highest values
 */
export function summaryRows({row, column}: CellSummary): Array<[label: string, value: number]> {
    return [
        ...(row === undefined ? [] : [['Row mean', row.mean], ['Row max', row.max]] as Array<[string, number]>),
        ...(column === undefined ? [] : [['Column mean', column.mean], ['Column max', column.max]] as Array<[string, number]>),
    ]
}

/**
 * @return The mean and highest of the finite values, or `undefined` when there are none
 */
function summaryOf(data: Array<number>): Summary | undefined {
    const values = data.filter(value => Number.isFinite(value))
    if (values.length === 0) return undefined
    return {
        mean: values.reduce((sum, value) => sum + value, 0) / values.length,
        max: values.reduce((max, value) => Math.max(max, value), -Infinity)
    }
}

/**
 * What a tooltip says about where a cell's value is from
 * @param cell The cell
 * @return The number of its points, and whether the value is interpolated (a cell can have points, but no value of
 * its own, such as the variance of a single point)
 */
export function sourceOf({count, interpolated = false}: {count: number, interpolated?: boolean}): string {
    if (interpolated && count === 0) return 'no data (interpolated)'
    const points = `${formatNumber(count, ",")} ${count === 1 ? 'point' : 'points'}`
    return interpolated ? `${points} (interpolated)` : points
}
