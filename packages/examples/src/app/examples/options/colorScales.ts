import * as d3 from "d3";

/**
 * The color scales for the heatmap, by name, each with its label and its color for a value's place
 * in the range (from 0, the lowest, to 1, the highest)
 */
export const COLOR_SCALES = {
    magma: ['Magma', d3.interpolateMagma],
    inferno: ['Inferno', d3.interpolateInferno],
    plasma: ['Plasma', d3.interpolatePlasma],
    viridis: ['Viridis', d3.interpolateViridis],
    cividis: ['Cividis', d3.interpolateCividis],
    greys: ['Grays', d3.interpolateGreys],
} satisfies Record<string, [label: string, interpolator: (fraction: number) => string]>

export type ColorScaleName = keyof typeof COLOR_SCALES
