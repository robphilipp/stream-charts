import type {ReactElement} from "react";
import type {TooltipStyle} from "./tooltipUtils";
import {type CellSummary, cellSummaryOf, sourceOf} from "./heatmap2DSummary";
import {CellSummaryView} from "./CellSummaryView";
import {TooltipContent} from "./TooltipContent";
import {formatNumber, formatValue} from "../utils";
import type {Continuous2DDatum} from "../series/continuous2DSeries";
import type {GridCell} from "../plots/plot-utils/pointGrid";

/**
 * What the {@link HeatmapPlotContinuous2D} hands its tooltip about the hovered cell (along with the points
 * in it)
 */
export interface HeatmapContinuous2DTooltipMetadata {
    /** The hovered cell */
    cell: GridCell
    /** The cells of the hovered cell's row that have points in them, in the order of their x-bins */
    row: Array<GridCell>
    /** The cells of the hovered cell's column that have points in them, in the order of their y-bins */
    column: Array<GridCell>
}

/**
 * The properties of the {@link HeatmapContinuous2DTooltipContent}
 */
export interface Props {
    /** Formats the ends of the cell's x-bin (default: up to three decimals) */
    xFormatter?: (x: number) => string
    /** Formats the ends of the cell's y-bin (default: up to three decimals) */
    yFormatter?: (y: number) => string
    /** Formats a cell's value (default: the library's value format) */
    valueFormatter?: (value: number) => string
    /** Overrides parts of the {@link Tooltip}'s style */
    style?: Partial<TooltipStyle>
}

const formatEdge = (value: number): string => formatNumber(value, ",.3~f")

/**
 * The content of a {@link HeatmapPlotContinuous2D}'s tooltip (a child of the {@link Tooltip}): the ends of
 * the hovered cell's x- and y-bins, its value and its number of points, the mean and highest value of the
 * cells in its row and in its column, and a sparkline of the row's values, along the x-axis, with the cell
 * marked.
 */
export function HeatmapContinuous2DTooltipContent(props: Props): ReactElement | null {
    const {xFormatter = formatEdge, yFormatter = formatEdge, valueFormatter = formatValue, style} = props

    return (
        <TooltipContent<Continuous2DDatum, Partial<HeatmapContinuous2DTooltipMetadata>, {cell: GridCell, summary: CellSummary}>
            style={style}
            capture={(_seriesName, _time, {metadata: {cell, row = [], column = []}}) => cell === undefined ? undefined : {
                cell,
                summary: cellSummaryOf(
                    cell.value,
                    row.map(({x, value}) => ({place: x[0], value})),
                    column.map(({value}) => value),
                    cell.interpolated ? undefined : cell.x[0]
                ),
            }}
        >
            {({cell, summary}, tooltipStyle) =>
                <CellSummaryView
                    title={`x: ${cell.x.map(xFormatter).join(' to ')}, y: ${cell.y.map(yFormatter).join(' to ')}`}
                    note={sourceOf(cell)}
                    content={summary}
                    valueFormatter={valueFormatter}
                    tooltipStyle={tooltipStyle}
                />
            }
        </TooltipContent>
    )
}
