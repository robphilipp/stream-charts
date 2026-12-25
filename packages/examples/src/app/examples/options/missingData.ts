import type {MissingDataPolicy} from "stream-charts";

/** What a heatmap does about cells without data, with their names */
export const MISSING_DATA_POLICIES: Record<MissingDataPolicy, string> = {
    hatch: "Hatched",
    interpolate: "Interpolated",
}
