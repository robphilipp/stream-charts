import type {ReactElement} from "react";
import type {TooltipStyle} from "./tooltipUtils";
import {type CellSummary, cellSummaryOf, sourceOf} from "./heatmap2DSummary";
import {CellSummaryView} from "./CellSummaryView";
import {TooltipContent} from "./TooltipContent";
import {formatValue} from "../utils";
import type {OrdinalDatum} from "../series/ordinalSeries";
import type {OrdinalCell} from "../plots/plot-utils/ordinalBins";

/**
 * What the {@link HeatmapPlotOrdinal2D} hands its tooltip about the hovered cell (along with the points in it)
 */
export interface HeatmapOrdinal2DTooltipMetadata {
    /** The hovered cell */
    cell: OrdinalCell
    /** The cells of the hovered cell's row that have points in them, in the order of the x-axis' categories */
    row: Array<OrdinalCell>
    /**
     * The cells of the hovered cell's column (its x-category) that have points in them, for the rows that the
     * chart's filter lets through
     */
    column: Array<OrdinalCell>
}

/**
 * The properties of the {@link HeatmapOrdinal2DTooltipContent}
 */
export interface Props {
    /** Formats the x-category (default: as it is) */
    xFormatter?: (category: string) => string
    /** Formats the y-category (default: as it is) */
    yFormatter?: (category: string) => string
    /** Formats a cell's value (default: the library's value format) */
    valueFormatter?: (value: number) => string
    /** Overrides parts of the {@link Tooltip}'s style */
    style?: Partial<TooltipStyle>
}

interface Content {
    x: string
    source: string
    y: string
    summary: CellSummary
}

/**
 * The content of a {@link HeatmapPlotOrdinal2D}'s tooltip (a child of the {@link Tooltip}): the
 * hovered cell's y- and x-categories, its value and number of points, the mean and highest value of its row and of its
 * column, and a sparkline of the row's values, along the x-axis, with the cell marked.
 */
export function HeatmapOrdinal2DTooltipContent(props: Props): ReactElement | null {
    const {xFormatter = asIs, yFormatter = asIs, valueFormatter = formatValue, style} = props

    return (
        <TooltipContent<OrdinalDatum, Partial<HeatmapOrdinal2DTooltipMetadata>, Content>
            style={style}
            capture={(seriesName, _time, {metadata}) => captureContent(seriesName, metadata)}
        >
            {({x, y, source, summary}, tooltipStyle) =>
                <CellSummaryView
                    title={`${yFormatter(y)} × ${xFormatter(x)}`}
                    note={source}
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
    {cell, row = [], column = []}: Partial<HeatmapOrdinal2DTooltipMetadata>,
): Content | undefined {
    if (cell === undefined) return undefined
    return {
        x: cell.ordinal,
        y: seriesName,
        source: sourceOf(cell),
        summary: cellSummaryOf(
            cell.value,
            row.map(({value}, index) => ({place: index, value})),
            column.map(({value}) => value),
            cell.interpolated ? undefined : row.findIndex(({ordinal}) => ordinal === cell.ordinal)
        ),
    }
}
