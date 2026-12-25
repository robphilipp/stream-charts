import type {ReactElement} from "react";
import {categoryTooltipY, type Sparkline, sparklineFor, type TooltipStyle} from "./tooltipUtils";
import {sourceOf} from "./heatmap2DSummary";
import {TooltipContent} from "./TooltipContent";
import {formatTime, formatValue} from "../utils";
import {useChart} from "../hooks/useChart";
import type {OrdinalStringAxis, SeriesLineStyle} from "../axes/axes";
import {usePlotDimensions} from "../hooks/usePlotDimensions";
import type {Datum} from "../series/timeSeries";
import type {ContinuousAxisRange} from "../axes/ContinuousAxisRange";
import type {TimeCell} from "../plots/plot-utils/timeCells";

/**
 * What the {@link HeatmapPlot} hands its tooltip about the hovered cell (along with the points in it)
 */
export interface HeatmapTooltipMetadata {
    /** The hovered cell */
    cell: TimeCell
    /** The cells of the hovered cell's row that have points in them, in the order of time */
    cells: Array<TimeCell>
}

/**
 * The properties of the {@link HeatmapTooltipContent}
 */
export interface Props {
    /** Formats a time (default: the library's time format) */
    xFormatter?: (value: number) => string
    /** Formats a cell's value (default: the library's value format) */
    yFormatter?: (value: number) => string
    /** Overrides parts of the {@link Tooltip}'s style */
    style?: Partial<TooltipStyle>
}

// the size of the tooltip's sparkline (of the row's values)
const SPARKLINE_WIDTH = 180
const SPARKLINE_HEIGHT = 36

interface Content {
    seriesName: string
    start: number
    end: number
    value: number
    source: string
    mean: number | undefined
    max: number | undefined
    sparkline: Sparkline | undefined
    axis: OrdinalStringAxis
}

/**
 * The content of a {@link HeatmapPlot}'s tooltip (a child of the {@link Tooltip}): the hovered cell's
 * row, its time bin, value and number of points, the row's mean and highest value over the data the chart holds, and a
 * sparkline of those values with the cell marked.
 */
export function HeatmapTooltipContent(props: Props): ReactElement | null {
    const {axes} = useChart<Datum, SeriesLineStyle, Partial<HeatmapTooltipMetadata>, ContinuousAxisRange, OrdinalStringAxis>()
    const {yAxesState, axisAssignmentsFor} = axes
    const {margin, plotDimensions} = usePlotDimensions()
    const {xFormatter = formatTime, yFormatter = formatValue, style} = props

    return (
        <TooltipContent<Datum, Partial<HeatmapTooltipMetadata>, Content>
            style={style}
            capture={(seriesName, _time, tooltipData) => {
                const yAxisId = axisAssignmentsFor(seriesName).yAxis
                const axis = yAxesState
                    .axisFor(yAxisId)
                    .getOrThrow(() => new Error(`No assigned y-axis exists; axis_id: ${yAxisId}`))
                return captureContent(seriesName, tooltipData.metadata, axis)
            }}
            // (vertically, centered on the cell's row, as the raster's)
            topFor={(content, height) =>
                categoryTooltipY(content.seriesName, height, content.axis, margin, content.axis.scale.bandwidth(), plotDimensions)
            }
        >
            {(content, tooltipStyle) => <>
                <div style={{fontSize: tooltipStyle.fontSize, fontWeight: tooltipStyle.fontWeight}}>
                    {content.seriesName}
                </div>
                <div style={{fontSize: tooltipStyle.fontSize + 2, fontWeight: tooltipStyle.fontWeight + 150}}>
                    {yFormatter(content.value)}
                </div>
                <div style={{fontSize: tooltipStyle.fontSize}}>
                    {xFormatter(content.start)} – {xFormatter(content.end)}
                </div>
                <div style={{fontSize: tooltipStyle.fontSize}}>
                    {content.source}
                </div>
                {content.mean !== undefined && content.max !== undefined &&
                    <table style={{fontSize: tooltipStyle.fontSize, borderCollapse: 'collapse', border: 'none', marginTop: 6, width: 'auto'}}>
                        <tbody>
                        {[['Row mean', yFormatter(content.mean)], ['Row max', yFormatter(content.max)]].map(([label, value]) => (
                            <tr key={label}>
                                <td style={{padding: '1px 12px 1px 0', textAlign: 'left', border: 'none'}}>{label}</td>
                                <td style={{padding: '1px 0', textAlign: 'right', border: 'none'}}>{value}</td>
                            </tr>
                        ))}
                        </tbody>
                    </table>
                }
                {content.sparkline !== undefined &&
                    <svg width={SPARKLINE_WIDTH} height={SPARKLINE_HEIGHT} style={{display: 'block', marginTop: 8}} aria-hidden="true">
                        <path
                            d={content.sparkline.path}
                            fill="none"
                            stroke={tooltipStyle.fontColor}
                            strokeWidth={1.25}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                        />
                        {content.sparkline.mark !== undefined &&
                            <circle cx={content.sparkline.mark[0]} cy={content.sparkline.mark[1]} r={2.5} fill={tooltipStyle.fontColor}/>
                        }
                    </svg>
                }
            </>}
        </TooltipContent>
    )
}

function captureContent(
    seriesName: string,
    {cell, cells = []}: Partial<HeatmapTooltipMetadata>,
    axis: OrdinalStringAxis,
): Content | undefined {
    if (cell === undefined) return undefined
    const values = cells.map(({value}) => value).filter(value => Number.isFinite(value))
    return {
        seriesName,
        start: cell.start,
        end: cell.end,
        value: cell.value,
        source: sourceOf(cell),
        mean: values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined,
        max: values.length > 0 ? values.reduce((max, value) => Math.max(max, value), -Infinity) : undefined,
        sparkline: sparklineFor(
            cells.map(({start, value}) => ({time: start, value})),
            SPARKLINE_WIDTH, SPARKLINE_HEIGHT, 2, undefined, cell.interpolated ? undefined : cell.start
        ),
        axis,
    }
}
