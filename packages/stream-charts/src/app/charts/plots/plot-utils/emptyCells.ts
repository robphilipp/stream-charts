/*
    How the heatmaps show cells without a value: as a faint tint with diagonal lines. Lines, because any
    plain color could be mistaken for one of the color scale's (white, for example, for its lowest value).
 */

/**
 * The default color of the empty cells' tint and lines: shows on a light and on a dark background
 */
export const EMPTY_CELL_COLOR = '#808080'
/** The opacity of the tint and of the lines */
export const EMPTY_CELL_TINT_OPACITY = 0.12
export const EMPTY_CELL_LINE_OPACITY = 0.45
/** The horizontal distance (px) between the lines */
export const EMPTY_CELL_LINE_SPACING = 6

/** An area of the plot (px) */
export type Area = [x: number, y: number, width: number, height: number]

/**
 * The diagonal lines (at 45 degrees, going up to the right) that cover an area. They're the same lines
 * wherever the area is, so that those of neighboring areas join up.
 * @param area The area
 * @param spacing The horizontal distance between the lines
 * @return The ends of each line: x and y at the bottom, and x and y at the top
 */
export function hatchLines(
    [x, y, width, height]: Area,
    spacing: number
): Array<[x1: number, y1: number, x2: number, y2: number]> {
    if (width <= 0 || height <= 0) return []
    const lines: Array<[number, number, number, number]> = []
    // (x + y is the same all along a line)
    const last = Math.floor((x + width + y + height) / spacing)
    for (let i = Math.ceil((x + y) / spacing); i <= last; i++) {
        const sum = i * spacing
        lines.push([sum - y - height, y + height, sum - y, y])
    }
    return lines
}

/**
 * Hatches areas of the plot. Draw the cells that have a value over it.
 * @param context2D The canvas' context, with its origin at the plot's top-left corner
 * @param areas The areas
 * @param color The color of the tint and the lines
 * @param [offset=0] Moves the lines to the right by this much (px), so that they can scroll along with the cells
 */
export function drawEmptyCells(context2D: CanvasRenderingContext2D, areas: Array<Area>, color: string, offset: number = 0): void {
    if (areas.length === 0 || color === 'transparent') return
    // (not `Math.min(...)`, which can't take the great number of areas that there can be)
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
    areas.forEach(([x, y, width, height]) => {
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x + width)
        bottom = Math.max(bottom, y + height)
    })
    // (moving the lines by the distance between them changes nothing)
    const shift = Number.isFinite(offset) ? offset % EMPTY_CELL_LINE_SPACING : 0

    context2D.save()
    context2D.beginPath()
    areas.forEach(area => context2D.rect(...area))
    context2D.clip()
    context2D.fillStyle = color
    context2D.globalAlpha *= EMPTY_CELL_TINT_OPACITY
    context2D.fillRect(left, top, right - left, bottom - top)
    context2D.globalAlpha *= EMPTY_CELL_LINE_OPACITY / EMPTY_CELL_TINT_OPACITY
    context2D.strokeStyle = color
    context2D.lineWidth = 1
    context2D.beginPath()
    hatchLines([left - shift, top, right - left, bottom - top], EMPTY_CELL_LINE_SPACING).forEach(([x1, y1, x2, y2]) => {
        context2D.moveTo(x1 + shift, y1)
        context2D.lineTo(x2 + shift, y2)
    })
    context2D.stroke()
    context2D.restore()
}
