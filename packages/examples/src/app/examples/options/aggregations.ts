import type {AggregationName} from "stream-charts";

type AggregationOption = {
    label: string
    // whether its values are in the same range as those of the points themselves
    likeThePoints: boolean
    // the format of its values, padded to the same width, so that the color bar holds still
    format: string
}

/** The ways to turn a cell's points into its value */
export const AGGREGATIONS: Record<AggregationName, AggregationOption> = {
    mean: {label: "Mean", likeThePoints: true, format: "5.2f"},
    median: {label: "Median", likeThePoints: true, format: "5.2f"},
    min: {label: "Minimum", likeThePoints: true, format: "5.2f"},
    max: {label: "Maximum", likeThePoints: true, format: "5.2f"},
    latest: {label: "Latest", likeThePoints: true, format: "5.2f"},
    count: {label: "Count", likeThePoints: false, format: "5.0f"},
    sum: {label: "Sum", likeThePoints: false, format: "6.1f"},
    variance: {label: "Variance", likeThePoints: false, format: "6.3f"},
    stdDev: {label: "Std Dev", likeThePoints: false, format: "6.3f"},
}
