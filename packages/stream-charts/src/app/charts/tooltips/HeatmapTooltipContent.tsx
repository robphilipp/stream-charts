import type {ReactElement} from "react";
import {categoryTooltipY, type Sparkline, sparklineFor, type TooltipStyle} from "./tooltipUtils";
import {TooltipContent} from "./TooltipContent";
import {formatTime, formatValue} from "../utils";
import {useChart} from "../hooks/useChart";
import type {OrdinalStringAxis, SeriesLineStyle} from "../axes/axes";
import {usePlotDimensions} from "../hooks/usePlotDimensions";
import type {Datum} from "../series/timeSeries";
import type {ContinuousAxisRange} from "../axes/ContinuousAxisRange";
import type {Series} from "../plots/plot-utils/plot";

/**
 * What the {@link HeatmapPlot} hands its tooltip with the hovered cell: the cell's row's values (the
 * data the chart holds) and the time the cell starts (it ends at the cell's datum's time).
 */
export interface HeatmapTooltipMetadata {
    cells: Series<Datum>
    cellStart: number
}

export interface Props {
    /** Formats a time (default: the library's time format) */
    xFormatter?: (value: number) => string
    /** Formats a cell's value (default: the library's value format) */
    yFormatter?: (value: number) => string
    style?: Partial<TooltipStyle>
}

// the size of the tooltip's sparkline (of the row's values over the window)
const SPARKLINE_WIDTH = 180
const SPARKLINE_HEIGHT = 36

interface Content {
    seriesName: string
    start: number
    end: number
    value: number
    mean: number | undefined
    max: number | undefined
    sparkline: Sparkline | undefined
    axis: OrdinalStringAxis
}

/**
 * The content of a {@link HeatmapPlot}'s tooltip (a child of the {@link Tooltip}): the hovered cell's
 * row, its time bin and value, the row's mean and highest value over the window, and a sparkline of
 * the row's values over the window with the cell marked.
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
                return captureContent(seriesName, tooltipData.series[0], tooltipData.metadata, axis)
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
    selected: Datum | undefined,
    metadata: Partial<HeatmapTooltipMetadata>,
    axis: OrdinalStringAxis,
): Content | undefined {
    if (selected === undefined) return undefined
    const cells = metadata.cells
    const points: Array<{ time: number, value: number }> = []
    let sum = 0
    let count = 0
    let max = -Infinity
    if (cells !== undefined) {
        for (let i = 0; i < cells.length; i++) {
            const {x, y} = cells[i]!
            points.push({time: x, value: y})
            if (Number.isFinite(y)) {
                sum += y
                count += 1
                max = Math.max(max, y)
            }
        }
    }
    return {
        seriesName,
        start: metadata.cellStart ?? selected.x,
        end: selected.x,
        value: selected.y,
        mean: count > 0 ? sum / count : undefined,
        max: count > 0 ? max : undefined,
        sparkline: sparklineFor(points, SPARKLINE_WIDTH, SPARKLINE_HEIGHT, 2, undefined, selected.x),
        axis,
    }
}
