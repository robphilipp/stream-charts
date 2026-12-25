import type {ReactElement} from "react";
import type {TooltipStyle} from "./tooltipUtils";
import {type CellSummary, cellSummaryOf} from "./heatmap2DSummary";
import {CellSummaryView} from "./CellSummaryView";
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

interface Content {
    x: string
    y: string
    summary: CellSummary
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
            {({x, y, summary}, tooltipStyle) =>
                <CellSummaryView
                    title={`${yFormatter(y)} × ${xFormatter(x)}`}
                    content={summary}
                    valueFormatter={valueFormatter}
                    tooltipStyle={tooltipStyle}
                />
            }
        </TooltipContent>
    )
}

const asIs = (category: string): string => category

function captureContent(
    seriesName: string,
    selected: OrdinalDatum | undefined,
    {row = [], column = []}: Partial<HeatmapOrdinal2DTooltipMetadata>,
): Content | undefined {
    if (selected === undefined) return undefined
    return {
        x: selected.ordinal,
        y: seriesName,
        summary: cellSummaryOf(
            selected.value,
            row.map(({value}, index) => ({place: index, value})),
            column.map(({value}) => value),
            row.findIndex(({ordinal}) => ordinal === selected.ordinal)
        ),
    }
}
