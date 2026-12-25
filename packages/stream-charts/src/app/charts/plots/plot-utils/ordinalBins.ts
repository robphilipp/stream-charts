import type {OrdinalDatum} from "../../series/ordinalSeries";
import {addTo, type Aggregation, aggregateOf, newTally, type Tally} from "./aggregation";
import {interpolatedValuesOf} from "./missingData";
import type {Series} from "./plot";
import {pointsInTimeBin, type TimeBin} from "./timeWindow";

/*
    Turns the latest points of a row of the heatmap with two category axes (see `HeatmapPlotOrdinal2D`) into its
    cells, apart from React and the canvas.
 */

/**
 * A cell of the heatmap with two category axes: the points for its x- and y-category in the latest time bin
 */
export interface OrdinalCell {
    /** The cell's x-category */
    readonly ordinal: string
    /** The cell's value: the aggregate of its points */
    readonly value: number
    /** The number of points in the cell */
    readonly count: number
    /** The time of the cell's latest point (for an interpolated one, the end of the time bin) */
    readonly time: number
    /** `true` when the value is interpolated from the cells around it, because the cell has no value of its own */
    readonly interpolated?: boolean
}

/**
 * A row's cells, with what they were made from, so that a repaint without new points can use them again
 */
export interface OrdinalBinnedRow {
    readonly data: Series<OrdinalDatum>
    readonly bin: TimeBin
    readonly aggregation: Aggregation<OrdinalDatum>
    readonly lastPoint: OrdinalDatum | undefined
    /** The cells that have points in them */
    readonly cells: Array<OrdinalCell>
}

/**
 * Calculates a row's cells
 * @param previous The row's cells at the last repaint (`undefined` for a new row)
 * @param data The row's points, in time order
 * @param bin The time bin
 * @param aggregation How a cell's points are turned into its value
 * @return The row's cells: the previous ones, when they're still up to date
 */
export function ordinalBinnedRowOf(
    previous: OrdinalBinnedRow | undefined,
    data: Series<OrdinalDatum>,
    bin: TimeBin,
    aggregation: Aggregation<OrdinalDatum>
): OrdinalBinnedRow {
    const lastPoint: OrdinalDatum | undefined = data.length > 0 ? data[data.length - 1] : undefined
    if (
        previous !== undefined && previous.data === data && previous.lastPoint === lastPoint &&
        previous.bin.latest === bin.latest && previous.bin.binSize === bin.binSize && previous.aggregation === aggregation
    ) {
        return previous
    }
    const tallies = new Map<string, Tally<OrdinalDatum>>()
    pointsInTimeBin(data, bin).forEach(point => {
        let tally = tallies.get(point.ordinal)
        if (tally === undefined) {
            tally = newTally(aggregation)
            tallies.set(point.ordinal, tally)
        }
        addTo(tally, point, point.time, point.value)
    })
    const cells = Array.from(tallies, ([ordinal, tally]): OrdinalCell =>
        ({ordinal, value: aggregateOf(tally, aggregation), count: tally.count, time: tally.time})
    )
    return {data, bin, aggregation, lastPoint, cells}
}

/**
 * Interpolates the missing values of rows that share their axes (see `interpolatedValuesOf`)
 * @param rows The rows, by their y-category
 * @param xCategories The categories of the x-axis
 * @param yCategories The categories of the y-axis
 * @return The rows, with the cells that have an interpolated value
 */
export function interpolatedOrdinalRowsOf(
    rows: Map<string, OrdinalBinnedRow>,
    xCategories: Array<string>,
    yCategories: Array<string>
): Map<string, OrdinalBinnedRow> {
    const columns = xCategories.length
    const columnIndexes = new Map(xCategories.map((category, i) => [category, i]))
    const values = new Float64Array(columns * yCategories.length).fill(NaN)
    yCategories.forEach((category, row) => rows.get(category)?.cells.forEach(({ordinal, value}) => {
        const column = columnIndexes.get(ordinal)
        if (column !== undefined) values[row * columns + column] = value
    }))
    const interpolated = interpolatedValuesOf(values, columns)

    const filled = new Map(rows)
    yCategories.forEach((category, rowIndex) => {
        const row = rows.get(category)
        if (row === undefined) return
        const added = new Map<string, OrdinalCell>()
        xCategories.forEach((ordinal, column) => {
            const value = interpolated[rowIndex * columns + column]
            if (Number.isFinite(value)) added.set(ordinal, {ordinal, value, count: 0, time: row.bin.latest, interpolated: true})
        })
        if (added.size === 0) return
        // (a cell can have points, but no value)
        const cells = row.cells.map(cell => {
            const replacement = added.get(cell.ordinal)
            added.delete(cell.ordinal)
            return replacement === undefined ? cell : {...replacement, count: cell.count}
        })
        filled.set(category, {...row, cells: [...cells, ...added.values()]})
    })
    return filled
}
