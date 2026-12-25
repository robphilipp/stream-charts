import type {OrdinalDatum} from "../../series/ordinalSeries";
import {addTo, type Aggregation, aggregateOf, newTally, type Tally} from "./aggregation";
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
    /** The time of the cell's latest point */
    readonly time: number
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
