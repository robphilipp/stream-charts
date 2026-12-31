import {type CurveFactory, curveLinear} from "d3";
import type {BarChartElementId} from "../BarPlot";

/**
 * A curve that draws nothing, for plots without a line between their points. (It's an actual curve,
 * rather than `undefined`, because a plot can't tell a property that's `undefined` from one that
 * wasn't given, and would use its default curve.)
 */
export const NoCurveFactory: CurveFactory = () => ({
    areaStart: () => undefined,
    areaEnd: () => undefined,
    lineStart: () => undefined,
    lineEnd: () => undefined,
    point: () => undefined,
})

/**
 * The curve for the edges of an area around a series' line: that of the line, or straight edges when
 * there's no line, so that the area is still drawn
 * @param interpolation The curve of the series' line
 * @return The curve of the area's edges
 */
export function areaCurveFor(interpolation: CurveFactory): CurveFactory {
    return interpolation === NoCurveFactory ? curveLinear : interpolation
}

// constants identifying the bar-chart elements for which mouse-over/mouse-leave events are defined
export const STREAM_CHARTS_BAR_CHART_ID = 'stream-charts-bar-chart'
export const TOOLTIP_PROVIDER_ID = STREAM_CHARTS_BAR_CHART_ID + '-tooltip-provider'
export const BAR_CHART_TOOLTIP_PROVIDER_IDS: BarChartElementId = {
    currentValue: TOOLTIP_PROVIDER_ID + '-current-value',
    meanValue: TOOLTIP_PROVIDER_ID + '-mean-value',
    minMax: TOOLTIP_PROVIDER_ID + '-min-max',
    windowedMeanValue: TOOLTIP_PROVIDER_ID + '-windowed-min-max',
    windowedMinMax: TOOLTIP_PROVIDER_ID + '-windowed-mean'
}