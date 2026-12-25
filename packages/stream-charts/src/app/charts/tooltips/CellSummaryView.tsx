import type {ReactElement} from "react";
import type {TooltipStyle} from "./tooltipUtils";
import {type CellSummary, SPARKLINE_HEIGHT, SPARKLINE_WIDTH, summaryRows} from "./heatmap2DSummary";

interface Props {
    /** Where the cell is */
    title: string
    /** More about the cell, below its value */
    note?: string
    content: CellSummary
    valueFormatter: (value: number) => string
    tooltipStyle: TooltipStyle
}

/**
 * The text and sparkline of the 2D heatmaps' tooltips
 * @param props The cell's place, its summary, and how to show them
 * @return The inside of the tooltip's box
 */
export function CellSummaryView(props: Props): ReactElement {
    const {title, note, content, valueFormatter, tooltipStyle} = props
    return (
        <>
            <div style={{fontSize: tooltipStyle.fontSize, fontWeight: tooltipStyle.fontWeight}}>
                {title}
            </div>
            <div style={{fontSize: tooltipStyle.fontSize + 2, fontWeight: tooltipStyle.fontWeight + 150}}>
                {valueFormatter(content.value)}
            </div>
            {note !== undefined && <div style={{fontSize: tooltipStyle.fontSize}}>{note}</div>}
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
        </>
    )
}
