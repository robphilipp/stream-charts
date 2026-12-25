import type {Datum} from "../../series/timeSeries";
import {addTo, type Aggregation, aggregateOf, binIndexOf, binTolerance, newTally, type Tally} from "./aggregation";
import {interpolatedValuesOf, type ValueBeyond, type ValuesBeyond} from "./missingData";
import type {Series} from "./plot";

/*
    Puts the points of a row of the time heatmap (see `HeatmapPlot`) into time bins, apart from React and the
    canvas.
 */

/**
 * A cell of the time heatmap: the points of a row in a time bin. A point at the time between two bins is in the
 * later one.
 */
export interface TimeCell {
    /** The start of the time bin */
    readonly start: number
    /** The end of the time bin */
    readonly end: number
    /** The cell's value: the aggregate of its points */
    readonly value: number
    /** The number of points in the cell */
    readonly count: number
    /** `true` when the value is interpolated from the cells around it, because the cell has no value of its own */
    readonly interpolated?: boolean
}

/**
 * A row's cells, kept from one repaint to the next, so that new points only cost the calculation of the bins
 * they're in
 */
export interface BinnedRow {
    readonly data: Series<Datum>
    readonly binSize: number
    readonly aggregation: Aggregation<Datum>
    /** The cells that have points in them, by the index of their bin, in the order of time */
    readonly cells: Map<number, TimeCell>
    /** The row's latest point when the cells were calculated */
    latest: Datum | undefined
}

/**
 * Finds the first point at or after a time (binary search)
 * @param data The row's points, in time order
 * @param time The time
 * @return The index of the point, or the data's length when all the points are before the time
 */
export function firstIndexFrom(data: Series<Datum>, time: number): number {
    let low = 0
    let high = data.length
    while (low < high) {
        const mid = (low + high) >>> 1
        if (data[mid].x < time) low = mid + 1
        else high = mid
    }
    return low
}

// a copy of the points from an index on, as a plain array (each index into a series' `FastShiftArray` goes
// through a proxy, which is slow for a great many of them)
function pointsFrom(data: Series<Datum>, index: number): Array<Datum> {
    const points = data.slice(index)
    return Array.isArray(points) ? points : points.toArray()
}

// the time from which to look for a bin's points: a hair before its start (see the rounding in `binIndexOf`)
const searchStart = (bin: number, binSize: number): number => (bin - 2 * binTolerance(bin)) * binSize

/**
 * Brings a row's cells up to date with its points. Points are only ever added after the latest one, so the only
 * bins to calculate are the latest one and those after it.
 * @param previous The row's cells at the last repaint, which are updated in place (`undefined` for a new row)
 * @param data The row's points, in time order
 * @param binSize The length of the time bins
 * @param aggregation How a cell's points are turned into its value
 * @return The row's cells
 */
export function binnedRowOf(
    previous: BinnedRow | undefined,
    data: Series<Datum>,
    binSize: number,
    aggregation: Aggregation<Datum>
): BinnedRow {
    const latest: Datum | undefined = data.length > 0 ? data[data.length - 1] : undefined
    const known = previous !== undefined && previous.data === data && previous.binSize === binSize &&
        previous.aggregation === aggregation && !(latest !== undefined && previous.latest !== undefined && latest.x < previous.latest.x)
    const row: BinnedRow = known ? previous : {data, binSize, aggregation, cells: new Map(), latest: undefined}
    if (latest === undefined || latest === row.latest) return row

    const firstBin = row.latest === undefined ? -Infinity : binIndexOf(row.latest.x, binSize)
    const from = firstBin === -Infinity ? 0 : firstIndexFrom(data, searchStart(firstBin, binSize))
    const tallies = new Map<number, Tally<Datum>>()
    for (const point of pointsFrom(data, from)) {
        if (!Number.isFinite(point.x)) continue
        const bin = binIndexOf(point.x, binSize)
        if (bin < firstBin) continue
        let tally = tallies.get(bin)
        if (tally === undefined) {
            tally = newTally(aggregation)
            tallies.set(bin, tally)
        }
        addTo(tally, point, point.x, point.y)
    }
    tallies.forEach((tally, bin) => row.cells.set(bin, {
        start: bin * binSize,
        end: (bin + 1) * binSize,
        value: aggregateOf(tally, aggregation),
        count: tally.count,
    }))
    row.latest = latest
    return row
}

/**
 * The times of the first and latest points of a row, leaving out points whose time isn't a (finite) number
 * @param data The row's points, in time order
 * @return The times, or `undefined` when there are none
 */
export function heldTimesOf(data: Series<Datum>): [first: number, latest: number] | undefined {
    let first = 0
    while (first < data.length && !Number.isFinite(data[first].x)) first++
    if (first === data.length) return undefined
    let latest = data.length - 1
    while (!Number.isFinite(data[latest].x)) latest--
    return [data[first].x, data[latest].x]
}

/**
 * Forgets the cells before a time (those whose points have been dropped). The cell that holds the time stays as
 * it is, rather than changing its value as its points are dropped one by one.
 * @param row The row's cells
 * @param time The time of the row's oldest point (`Infinity` when it has none)
 */
export function dropCellsBefore({cells, binSize}: BinnedRow, time: number): void {
    const oldest = binIndexOf(time, binSize)
    for (const bin of cells.keys()) {
        if (!(bin < oldest)) return
        cells.delete(bin)
    }
}

/**
 * The part of a row to draw
 */
export interface VisibleRow {
    /** The cells that have a (finite) value */
    cells: Array<TimeCell>
    /** The stretches of time for which there's no value */
    missing: Array<[start: number, end: number]>
}

/**
 * Finds the cells of a row that are (at least partly) in a time interval, and the stretches without a value.
 *
 * The latest bin is usually still filling up. It ends (for now) at the latest time, and isn't missing when
 * there's no point in it yet. Nothing is missing before the chart's first point or after its latest one, either.
 * @param row The row's cells
 * @param interval The time interval
 * @param held The times of the first and of the latest point of all the rows
 * @return The cells, and the stretches without a value
 */
export function visibleRowOf(
    {cells, binSize}: BinnedRow,
    [start, end]: [start: number, end: number],
    [first, latest]: [first: number, latest: number]
): VisibleRow {
    const visible: VisibleRow = {cells: [], missing: []}
    if (!(first <= latest) || !(start < end)) return visible
    const openBin = binIndexOf(latest, binSize)
    const from = Math.max(binIndexOf(start, binSize), binIndexOf(first, binSize))
    const to = Math.min(binIndexOf(end, binSize), openBin)

    // (whichever is less work: looking up the bins in the interval, or going through the row's cells)
    const bins: Array<number> = []
    if (to - from < cells.size) {
        for (let bin = from; bin <= to; bin++) if (cells.has(bin)) bins.push(bin)
    } else {
        cells.forEach((_, bin) => {
            if (bin >= from && bin <= to) bins.push(bin)
        })
    }

    // the first bin that hasn't been accounted for
    let next = from
    const missingUntil = (bin: number): void => {
        if (bin > next) visible.missing.push([next * binSize, bin * binSize])
    }
    for (const bin of bins) {
        const cell = cells.get(bin)
        if (cell === undefined || !Number.isFinite(cell.value)) continue
        missingUntil(bin)
        visible.cells.push(cell.end > latest ? {...cell, end: Math.max(cell.start, latest)} : cell)
        next = bin + 1
    }
    missingUntil(Math.min(to + 1, openBin))
    return visible
}

/**
 * The points in a cell
 * @param data The row's points, in time order
 * @param bin The index of the cell's bin
 * @param binSize The length of the time bins
 * @return The points
 */
export function pointsInBin(data: Series<Datum>, bin: number, binSize: number): Array<Datum> {
    const points: Array<Datum> = []
    for (let i = firstIndexFrom(data, searchStart(bin, binSize)); i < data.length; i++) {
        const index = binIndexOf(data[i].x, binSize)
        if (index > bin) break
        if (index === bin) points.push(data[i])
    }
    return points
}

// with more cells than this in view, they aren't filled in (it would take too long)
const MAX_FILLED_CELLS = 400_000

/**
 * A row, with its place among the rows
 */
export interface PlacedRow {
    /** The index of the row's category on the y-axis */
    index: number
    binned: BinnedRow
    visible: VisibleRow
}

// the nearest cell with a value that's before a bin, or after one (`undefined` when there's none)
function nearestCell(
    {cells}: BinnedRow,
    bin: number,
    direction: -1 | 1,
    [first, last]: [first: number, last: number]
): ValueBeyond | undefined {
    const beyondEnd = direction < 0 ? bin - first : last - bin
    // (whichever is less work: looking up the bins one by one, or going through the row's cells)
    if (beyondEnd <= cells.size) {
        for (let distance = 1; distance <= beyondEnd; distance++) {
            const value = cells.get(bin + direction * distance)?.value
            if (value !== undefined && Number.isFinite(value)) return {value, distance}
        }
        return undefined
    }
    let nearest: ValueBeyond | undefined
    cells.forEach(({value}, index) => {
        const distance = direction * (index - bin)
        if (distance < 1 || distance > beyondEnd || !Number.isFinite(value)) return
        if (nearest === undefined || distance < nearest.distance) nearest = {value, distance}
    })
    return nearest
}

/**
 * Interpolates the missing values of rows that share their axes and bins (see `interpolatedValuesOf`). The latest
 * bin, which is still filling up, doesn't count. The nearest cell with a value does, however far out of view it is,
 * so a cell keeps its value when the plot is zoomed or panned.
 * @param rows The rows
 * @param numRows The number of categories on the y-axis
 * @param interval The visible time interval
 * @param held The times of the first and of the latest point of all the rows
 * @return For each row, its cells, those with an interpolated value included, and the stretches that still don't
 * have one
 */
export function interpolatedRowsOf(
    rows: Array<PlacedRow>,
    numRows: number,
    [start, end]: [start: number, end: number],
    [first, latest]: [first: number, latest: number]
): Array<VisibleRow> {
    const unchanged = rows.map(({visible}) => visible)
    if (unchanged.every(({missing}) => missing.length === 0)) return unchanged

    const {binSize} = rows[0].binned
    const firstBin = binIndexOf(first, binSize)
    const lastBin = binIndexOf(latest, binSize) - 1
    const from = Math.max(binIndexOf(start, binSize), firstBin)
    const to = Math.min(binIndexOf(end, binSize), lastBin)
    const columns = to - from + 1
    if (columns < 1 || columns * numRows > MAX_FILLED_CELLS) return unchanged

    const values = new Float64Array(columns * numRows).fill(NaN)
    const beyond: ValuesBeyond = {left: [], right: [], above: [], below: []}
    rows.forEach(({index, binned, visible}) => {
        visible.cells.forEach(cell => {
            const column = Math.round(cell.start / binSize) - from
            if (column < columns) values[index * columns + column] = cell.value
        })
        if (visible.missing.length === 0) return
        beyond.left[index] = nearestCell(binned, from, -1, [firstBin, lastBin])
        beyond.right[index] = nearestCell(binned, to, 1, [firstBin, lastBin])
    })
    const interpolated = interpolatedValuesOf(values, columns, beyond)

    return rows.map(({index, binned, visible}) => {
        const cells = visible.cells.slice()
        const missing: VisibleRow['missing'] = []
        visible.missing.forEach(([gapStart, gapEnd]) => {
            // the first bin of the gap that hasn't been accounted for
            const last = Math.round(gapEnd / binSize)
            let next = Math.round(gapStart / binSize)
            for (let bin = next; bin < last; bin++) {
                const value = interpolated[index * columns + bin - from]
                if (!Number.isFinite(value)) continue
                if (bin > next) missing.push([next * binSize, bin * binSize])
                cells.push({
                    start: bin * binSize, end: (bin + 1) * binSize, value,
                    count: binned.cells.get(bin)?.count ?? 0, interpolated: true,
                })
                next = bin + 1
            }
            if (last > next) missing.push([next * binSize, last * binSize])
        })
        return {cells, missing}
    })
}
