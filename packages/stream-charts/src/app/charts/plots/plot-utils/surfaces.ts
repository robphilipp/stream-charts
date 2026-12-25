import {rgb} from "d3";
import type {Dimensions} from "../../styling/margins";
import {
    canInterpolate,
    type CellInterpolation,
    type CellValues,
    paintSurface,
    type PixelBins,
    pixelBinsFor,
    type PlaceFinder,
} from "./smoothGrid";

/*
    Draws the 2D heatmaps' cells as smooth surfaces onto the chart's canvas. (For the arithmetic, see
    `smoothGrid.ts`.)
 */

/**
 * The values of a grid's cells, and where they are on the plot
 */
export interface PlacedGrid {
    grid: CellValues
    xPlaces: PlaceFinder
    yPlaces: PlaceFinder
}

/**
 * A grid to draw as a smooth surface, with the bins of the plot's pixels
 */
export interface Surface {
    grid: CellValues
    columns: PixelBins
    rows: PixelBins
}

/**
 * Prepares the grids to be drawn as smooth surfaces
 * @param grids The grids
 * @param plotDimensions The plot's size
 * @param interpolation The kind of interpolation
 * @return The surfaces, or `undefined` when the cells are smaller than a pixel, so that there's nothing to
 * interpolate
 */
export function surfacesOf(
    grids: Array<PlacedGrid>,
    {width, height}: Dimensions,
    interpolation: Exclude<CellInterpolation, 'none'>
): Array<Surface> | undefined {
    const surfaces = grids.map(({grid, xPlaces, yPlaces}) => ({
        grid,
        columns: pixelBinsFor(xPlaces, Math.ceil(width), interpolation),
        rows: pixelBinsFor(yPlaces, Math.ceil(height), interpolation),
    }))
    return surfaces.every(({columns, rows}) => canInterpolate(columns) && canInterpolate(rows)) ? surfaces : undefined
}

/**
 * Draws smooth surfaces, on top of each other
 * @param context2D The chart's canvas context, with its origin at the plot's top-left corner
 * @param canvas The canvas to put the pixels together on (the chart's own one is scaled and clipped, which
 * writing pixels to it would ignore)
 * @param surfaces The surfaces
 * @param plotDimensions The plot's size
 * @param range The values at the bottom and top of the colors
 * @param pixelColors The colors, one for each level
 */
export function drawSurfaces(
    context2D: CanvasRenderingContext2D,
    canvas: HTMLCanvasElement,
    surfaces: Array<Surface>,
    plotDimensions: Dimensions,
    range: [bottom: number, top: number],
    pixelColors: Uint32Array
): void {
    const width = Math.ceil(plotDimensions.width)
    const height = Math.ceil(plotDimensions.height)
    const surfaceContext = canvas.getContext('2d')
    if (surfaceContext === null || width <= 0 || height <= 0) return
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height

    const image = surfaceContext.createImageData(width, height)
    const pixels = new Uint32Array(image.data.buffer)
    surfaces.forEach(({grid, columns, rows}) => paintSurface(grid, columns, rows, range, pixelColors, pixels))
    surfaceContext.putImageData(image, 0, 0)
    context2D.drawImage(canvas, 0, 0)
}

/**
 * The colors as the pixels of an image (whose bytes are red, green, blue, and opacity)
 * @param colors The (CSS) colors
 * @return The pixels
 */
export function pixelColorsOf(colors: Array<string>): Uint32Array {
    const bytes = new Uint8ClampedArray(colors.flatMap(color => {
        const {r, g, b, opacity} = rgb(color)
        return [r, g, b, 255 * opacity]
    }))
    return new Uint32Array(bytes.buffer)
}
