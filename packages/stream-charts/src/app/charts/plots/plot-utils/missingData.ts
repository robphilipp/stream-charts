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
 * The nearest value beyond an edge of the grid, and its distance (in cells) from the cell on that edge
 */
export interface ValueBeyond {
    readonly value: number
    readonly distance: number
}

/**
 * The nearest values beyond the edges of a grid that's a part of a larger one (`undefined` where there are none):
 * for each row, those to its left and right, and for each column, those above and below it
 */
export interface ValuesBeyond {
    left: Array<ValueBeyond | undefined>
    right: Array<ValueBeyond | undefined>
    above: Array<ValueBeyond | undefined>
    below: Array<ValueBeyond | undefined>
}

/**
 * Interpolates the missing values of a grid. A missing value that has values on both sides of it in its row, or in
 * its column (or both), is the mean of the nearest ones, each weighted by one over its distance. So in a gap in a
 * row, the values run in a straight line from one end to the other, and where there's a gap in both directions,
 * the narrower one counts the most.
 * @param values The grid's values, row by row (`NaN` for a missing one)
 * @param columns The number of columns
 * @param [beyond] The nearest values beyond the grid's edges, when it's the visible part of a larger one, so that a
 * cell's value doesn't depend on which part that is
 * @return The interpolated values, at the places of the missing ones (`NaN` everywhere else, and for those that
 * aren't between two values)
 */
export function interpolatedValuesOf(values: Float64Array, columns: number, beyond?: ValuesBeyond): Float64Array {
    const rows = columns > 0 ? values.length / columns : 0
    const sums = new Float64Array(values.length)
    const weights = new Float64Array(values.length)

    // fills the gaps in a row or a column
    const fillLine = (
        start: number, step: number, length: number, before: ValueBeyond | undefined, after: ValueBeyond | undefined
    ): void => {
        // the latest value, and where it is on the line (which can be before its start)
        let known = before !== undefined
        let last = before === undefined ? 0 : -before.distance
        let lastValue = before?.value ?? NaN
        const fillUntil = (next: number, nextValue: number): void => {
            for (let i = Math.max(0, last + 1); i < Math.min(length, next); i++) {
                const place = start + i * step
                sums[place] += lastValue / (i - last) + nextValue / (next - i)
                weights[place] += 1 / (i - last) + 1 / (next - i)
            }
        }
        for (let i = 0; i < length; i++) {
            const value = values[start + i * step]
            if (!Number.isFinite(value)) continue
            if (known && i - last > 1) fillUntil(i, value)
            known = true
            last = i
            lastValue = value
        }
        if (known && after !== undefined) fillUntil(length - 1 + after.distance, after.value)
    }
    for (let row = 0; row < rows; row++) {
        fillLine(row * columns, 1, columns, beyond?.left[row], beyond?.right[row])
    }
    for (let column = 0; column < columns; column++) {
        fillLine(column, columns, rows, beyond?.above[column], beyond?.below[column])
    }
    // (0 / 0 is NaN)
    for (let place = 0; place < sums.length; place++) sums[place] /= weights[place]
    return sums
}
