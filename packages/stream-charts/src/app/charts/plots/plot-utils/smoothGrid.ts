import type {ScaleBand, ScaleContinuousNumeric} from "d3";
import {colorLevel} from "./heatmapCells";

/*
    Draws a grid of cells as a smooth surface: each pixel's value is interpolated from the cells around it, and
    then turned into a color (rather than blending the colors, which would give colors that aren't on the scale).
 */

/**
 * How the values between the cells' centers are filled in:
 * - `none`: they aren't. Each cell is a rectangle of a single color.
 * - `linear`: in straight lines from one cell's center to the next (bilinear). Each cell's center has exactly
 *   the cell's value.
 * - `smooth`: with a curve without kinks (a quadratic B-spline), which also evens out some of the difference
 *   between neighboring cells, so peaks are a little lower. The best one for noisy data, and for contours.
 */
export type CellInterpolation = 'none' | 'linear' | 'smooth'

/**
 * The values of the cells, by the index of their row, and then of their column. The columns' and rows' indexes
 * are those of the {@link PixelBins}.
 */
export type CellValues = ReadonlyMap<number, ReadonlyMap<number, {readonly value: number}>>

/**
 * Finds a position's place on an axis, in cells: the first cell runs from 0 to 1, the second from 1 to 2, ...
 */
export type PlaceFinder = (position: number) => number

/**
 * The places on a numeric axis that's divided into bins
 * @param scale The axis' scale
 * @param binSize The size of the bins
 * @return Finds the places
 */
export const binPlaces = (scale: ScaleContinuousNumeric<number, number>, binSize: number): PlaceFinder =>
    position => scale.invert(position) / binSize

/**
 * The places on a category axis, whose cells are its categories
 * @param scale The axis' scale
 * @return Finds the places
 */
export function categoryPlaces(scale: ScaleBand<string>): PlaceFinder {
    const [first, second] = scale.domain()
    const start = scale(first) ?? 0
    // (the center of the first category, and the distance to the next one, which the scale's `step` doesn't have
    // the direction of)
    const center = start + scale.bandwidth() / 2
    const step = second === undefined ? scale.bandwidth() : (scale(second) ?? 0) - start
    return position => (position - center) / step + 0.5
}

/**
 * For each pixel along an axis, the bin it's in, and how much the bin before it, the bin itself, and the bin
 * after it count (three weights for each pixel, which add up to 1)
 */
export interface PixelBins {
    bins: Array<number>
    weights: Array<number>
}

/**
 * Finds the bins, and their weights, for the pixels along an axis
 * @param placeOf Finds a pixel's place on the axis
 * @param extent The number of pixels
 * @param interpolation The kind of interpolation
 * @return The pixels' bins and weights
 */
export function pixelBinsFor(
    placeOf: PlaceFinder,
    extent: number,
    interpolation: Exclude<CellInterpolation, 'none'>
): PixelBins {
    const bins: Array<number> = []
    const weights: Array<number> = []
    for (let pixel = 0; pixel < extent; pixel++) {
        const place = placeOf(pixel + 0.5)
        const bin = Math.floor(place)
        // the distance from the bin's center, in bins (-0.5 to 0.5)
        const offset = place - bin - 0.5
        bins.push(bin)
        if (interpolation === 'linear') {
            weights.push(Math.max(0, -offset), 1 - Math.abs(offset), Math.max(0, offset))
        } else {
            weights.push(0.5 * (0.5 - offset) ** 2, 0.75 - offset ** 2, 0.5 * (0.5 + offset) ** 2)
        }
    }
    return {bins, weights}
}

/**
 * Tells whether the pixels along an axis can show the space between the cells' centers: when there's more than
 * one cell to a pixel, there's nothing to interpolate
 * @param pixelBins The pixels' bins
 * @return `true` when the cells are at least a pixel in size
 */
export const canInterpolate = ({bins}: PixelBins): boolean =>
    bins.length > 0 && Math.abs(bins[bins.length - 1] - bins[0]) < bins.length

/**
 * Colors the pixels of a smooth surface. Cells without a value don't count for their neighbors, and the pixels
 * in them stay as they are, so missing data is still missing.
 * @param grid The cells' values
 * @param columns The bins of the pixels along the x-axis
 * @param rows The bins of the pixels along the y-axis
 * @param range The values at the bottom and top of the colors
 * @param colors The colors (as pixels), one for each color level
 * @param pixels The pixels to color, row by row
 */
export function paintSurface(
    grid: CellValues,
    columns: PixelBins,
    rows: PixelBins,
    [bottom, top]: [bottom: number, top: number],
    colors: Uint32Array,
    pixels: Uint32Array
): void {
    const width = columns.bins.length
    if (width === 0) return
    // (one more bin at each end, for the neighbors of the first and last ones)
    const firstBin = Math.min(columns.bins[0], columns.bins[width - 1]) - 1
    const numBins = Math.max(columns.bins[0], columns.bins[width - 1]) + 2 - firstBin

    // the values of a row of cells, side by side (undefined for a row without any)
    const known = new Map<number, Float64Array | undefined>()
    const valuesOf = (row: number): Float64Array | undefined => {
        if (known.has(row)) return known.get(row)
        const cells = grid.get(row)
        const values = cells === undefined ? undefined : new Float64Array(numBins).fill(NaN)
        cells?.forEach((cell, column) => {
            const index = column - firstBin
            if (index >= 0 && index < numBins && Number.isFinite(cell.value)) values![index] = cell.value
        })
        known.set(row, values)
        return values
    }

    // for the current row of pixels: each column's weighted sum of the values above, at, and below it, and the
    // sum of those weights
    const sums = new Float64Array(numBins)
    const totals = new Float64Array(numBins)
    for (let y = 0; y < rows.bins.length; y++) {
        const own = valuesOf(rows.bins[y])
        if (own === undefined) continue
        sums.fill(0)
        totals.fill(0)
        for (let i = 0; i < 3; i++) {
            const weight = rows.weights[3 * y + i]
            const values = valuesOf(rows.bins[y] + i - 1)
            if (values === undefined || weight === 0) continue
            for (let c = 0; c < numBins; c++) {
                // (NaN isn't equal to itself)
                if (values[c] === values[c]) {
                    sums[c] += weight * values[c]
                    totals[c] += weight
                }
            }
        }
        for (let x = 0; x < width; x++) {
            const c = columns.bins[x] - firstBin
            if (own[c] !== own[c]) continue
            const before = columns.weights[3 * x]
            const at = columns.weights[3 * x + 1]
            const after = columns.weights[3 * x + 2]
            const sum = before * sums[c - 1] + at * sums[c] + after * sums[c + 1]
            const total = before * totals[c - 1] + at * totals[c] + after * totals[c + 1]
            pixels[y * width + x] = colors[colorLevel(sum / total, bottom, top, colors.length)]
        }
    }
}
