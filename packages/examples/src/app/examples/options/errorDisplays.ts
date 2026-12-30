import type {ErrorDisplay} from "stream-charts";

/** How the scatter plot shows the errors of its points, with their names */
export const ERROR_DISPLAYS: Record<ErrorDisplay, string> = {
    none: "None",
    bars: "Bars",
    area: "Area",
}
