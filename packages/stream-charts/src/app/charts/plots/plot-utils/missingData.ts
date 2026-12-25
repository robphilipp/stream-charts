/*
    What the heatmaps do about cells without data: hatch them (see `emptyCells.ts`), or fill them in from the cells
    around them.
 */

/**
 * What a heatmap does about cells without data:
 * - `hatch`: marks them with diagonal lines
 * - `interpolate`: gives them a value that's interpolated from the nearest cells with data in their row and in
 *   their column. Only cells *between* cells with data get one. The others are still hatched.
 */
export type MissingDataPolicy = 'hatch' | 'interpolate'

/**
 * The number of cells beyond each edge of the plot that still count for the cells on it, for grids that can be a
 * great deal larger than the plot
 */
export const FILL_MARGIN = 32

/**
 * Interpolates the missing values of a grid. A missing value that has values on both sides of it in its row, or in
 * its column (or both), is the mean of the nearest ones, each weighted by one over its distance. So in a gap in a
 * row, the values run in a straight line from one end to the other, and where there's a gap in both directions,
 * the narrower one counts the most.
 * @param values The grid's values, row by row (`NaN` for a missing one)
 * @param columns The number of columns
 * @return The interpolated values, at the places of the missing ones (`NaN` everywhere else, and for those that
 * aren't between two values)
 */
export function interpolatedValuesOf(values: Float64Array, columns: number): Float64Array {
    const sums = new Float64Array(values.length)
    const weights = new Float64Array(values.length)
    // fills the gap between two places with a value that are in the same row or column
    const fillBetween = (first: number, last: number, step: number): void => {
        const length = (last - first) / step
        for (let i = 1; i < length; i++) {
            const place = first + i * step
            sums[place] += values[first] / i + values[last] / (length - i)
            weights[place] += 1 / i + 1 / (length - i)
        }
    }
    // the latest place with a value: of the row, and of each column
    const above = new Int32Array(columns).fill(-1)
    for (let start = 0; start < values.length; start += columns) {
        let left = -1
        for (let column = 0; column < columns; column++) {
            const place = start + column
            if (!Number.isFinite(values[place])) continue
            if (left >= 0) fillBetween(left, place, 1)
            left = place
            if (above[column] >= 0) fillBetween(above[column], place, columns)
            above[column] = place
        }
    }
    // (0 / 0 is NaN)
    return sums.map((sum, place) => sum / weights[place])
}
