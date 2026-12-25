import type {ReactElement} from "react";
import {type Sparkline, sparklineFor, type TooltipStyle} from "./tooltipUtils";
import {TooltipContent} from "./TooltipContent";
import {formatValue} from "../utils";
import type {OrdinalDatum} from "../series/ordinalSeries";

/**
 * What the {@link HeatmapPlotOrdinal2D} hands its tooltip with the hovered cell
 */
export interface HeatmapOrdinal2DTooltipMetadata {
    /** The data of the hovered cell's row, in the order of the x-axis' categories */
    row: Array<OrdinalDatum>
    /** The data of the hovered cell's column (its x-category), for the rows that the chart's filter lets through */
    column: Array<OrdinalDatum>
}

export interface Props {
    /** Formats the x-category (default: as it is) */
    xFormatter?: (category: string) => string
    /** Formats the y-category (default: as it is) */
    yFormatter?: (category: string) => string
    /** Formats a cell's value (default: the library's value format) */
    valueFormatter?: (value: number) => string
    style?: Partial<TooltipStyle>
}

// the size of the tooltip's sparkline (of the row's values)
const SPARKLINE_WIDTH = 180
const SPARKLINE_HEIGHT = 36

interface Summary {
    mean: number
    max: number
}

interface Content {
    x: string
    y: string
    value: number
    row: Summary | undefined
    column: Summary | undefined
    sparkline: Sparkline | undefined
}

/**
 * The content of a {@link HeatmapPlotOrdinal2D}'s tooltip (a child of the {@link Tooltip}): the
 * hovered cell's y- and x-categories and its value, the mean and highest value of its row and of its
 * column, and a sparkline of the row's values, along the x-axis, with the cell marked.
 */
export function HeatmapOrdinal2DTooltipContent(props: Props): ReactElement | null {
    const {xFormatter = asIs, yFormatter = asIs, valueFormatter = formatValue, style} = props

    return (
        <TooltipContent<OrdinalDatum, Partial<HeatmapOrdinal2DTooltipMetadata>, Content>
            style={style}
            capture={(seriesName, _time, {series, metadata}) => captureContent(seriesName, series[0], metadata)}
        >
            {(content, tooltipStyle) => <>
                <div style={{fontSize: tooltipStyle.fontSize, fontWeight: tooltipStyle.fontWeight}}>
                    {yFormatter(content.y)} × {xFormatter(content.x)}
                </div>
                <div style={{fontSize: tooltipStyle.fontSize + 2, fontWeight: tooltipStyle.fontWeight + 150}}>
                    {valueFormatter(content.value)}
                </div>
                <table style={{fontSize: tooltipStyle.fontSize, borderCollapse: 'collapse', border: 'none', marginTop: 6, width: 'auto'}}>
                    <tbody>
                    {summaryRows(content).map(([label, value]) => (
                        <tr key={label}>
                            <td style={{padding: '1px 12px 1px 0', textAlign: 'left', border: 'none'}}>{label}</td>
                            <td style={{padding: '1px 0', textAlign: 'right', border: 'none'}}>{valueFormatter(value)}</td>
                        </tr>
                    ))}
                    </tbody>
                </table>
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

const asIs = (category: string): string => category

/**
 * @return The labels and values of the row's and column's mean and highest values
 */
function summaryRows({row, column}: Content): Array<[label: string, value: number]> {
    return [
        ...(row === undefined ? [] : [['Row mean', row.mean], ['Row max', row.max]] as Array<[string, number]>),
        ...(column === undefined ? [] : [['Column mean', column.mean], ['Column max', column.max]] as Array<[string, number]>),
    ]
}

/**
 * @return The mean and highest of the finite values, or `undefined` when there are none
 */
function summaryOf(data: Array<OrdinalDatum>): Summary | undefined {
    const values = data.map(({value}) => value).filter(value => Number.isFinite(value))
    if (values.length === 0) return undefined
    return {
        mean: values.reduce((sum, value) => sum + value, 0) / values.length,
        max: values.reduce((max, value) => Math.max(max, value), -Infinity)
    }
}

function captureContent(
    seriesName: string,
    selected: OrdinalDatum | undefined,
    {row = [], column = []}: Partial<HeatmapOrdinal2DTooltipMetadata>,
): Content | undefined {
    if (selected === undefined) return undefined
    return {
        x: selected.ordinal,
        y: seriesName,
        value: selected.value,
        row: summaryOf(row),
        column: summaryOf(column),
        // (the sparkline runs along the x-axis' categories, so their places stand in for the times)
        sparkline: sparklineFor(
            row.map(({value}, index) => ({time: index, value})),
            SPARKLINE_WIDTH, SPARKLINE_HEIGHT, 2, undefined,
            row.findIndex(({ordinal}) => ordinal === selected.ordinal)
        ),
    }
}
