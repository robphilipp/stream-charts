import type {CellInterpolation} from "stream-charts";

/** The ways to fill in the values between the centers of a heatmap's cells, each with its label */
export const CELL_INTERPOLATIONS: Record<CellInterpolation, string> = {
    none: "None",
    linear: "Linear",
    smooth: "Smooth",
}
