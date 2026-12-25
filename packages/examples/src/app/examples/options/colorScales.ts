import * as d3 from "d3";
import type {Theme} from "../../ui/Themes.ts";

/**
 * A color scale for a light background: white for the lowest values, through yellow, orange, and
 * magenta, to a dark purple for the highest. (d3's own scales start with a dark color, or with a tint
 * rather than with white.)
 */
const interpolateDaylight: (fraction: number) => string = d3.piecewise(
    d3.interpolateLab,
    ['#ffffff', '#fee08b', '#fb8861', '#d3436e', '#8c2981', '#3b0f70']
)

/**
 * The color scales for the heatmap, by name, each with its label and its color for a value's place
 * in the range (from 0, the lowest, to 1, the highest)
 */
export const COLOR_SCALES = {
    daylight: ['Daylight', interpolateDaylight],
    magma: ['Magma', d3.interpolateMagma],
    inferno: ['Inferno', d3.interpolateInferno],
    plasma: ['Plasma', d3.interpolatePlasma],
    viridis: ['Viridis', d3.interpolateViridis],
    cividis: ['Cividis', d3.interpolateCividis],
    greys: ['Grays', d3.interpolateGreys],
} satisfies Record<string, [label: string, interpolator: (fraction: number) => string]>

export type ColorScaleName = keyof typeof COLOR_SCALES

/**
 * The color scale that suits a theme: one whose low values blend in with the theme's background
 * @param theme The theme
 * @return The name of the color scale
 */
export const defaultColorScaleFor = (theme: Theme): ColorScaleName => theme.name === 'light' ? 'daylight' : 'magma'

/** The number of colors the heatmaps start with: enough for them to look like a smooth range */
export const DEFAULT_COLOR_LEVELS = 64
