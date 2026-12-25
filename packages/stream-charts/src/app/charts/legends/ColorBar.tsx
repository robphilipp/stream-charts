/*
    A color bar (a continuous color legend) for the heatmap. It needs no chart context, so it can sit anywhere near
    the chart.
 */
import {type CSSProperties, type ReactElement, useCallback, useId, useSyncExternalStore} from "react"
import type {RangeStore} from "./rangeStore"
import {formatNumber} from "../utils"
import {
    EMPTY_CELL_COLOR,
    EMPTY_CELL_LINE_OPACITY,
    EMPTY_CELL_LINE_SPACING,
    EMPTY_CELL_TINT_OPACITY,
    hatchLines,
} from "../plots/plot-utils/emptyCells"

export interface Props {
    /** The colors, as the plot's `colorInterpolator`: a value's place in the range (0 to 1) to a color */
    colorInterpolator: (fraction: number) => string
    /** The values at the ends: as the plot's `valueDomain`, or the range its `onValueRangeChange` reports */
    range: [min: number, max: number]
    /** What the values are (e.g. "Hz"), after the top value */
    label?: string
    /** The bar's size (px; default 160 × 10) */
    width?: number
    height?: number
    /** The labels' color, and font size (px; default 11) */
    color?: string
    fontSize?: number
    /**
     * The format of the values at the ends, as a [d3 format specifier](https://d3js.org/d3-format)
     * (default: up to 3 significant figures). When the range follows the data, a fixed number of decimals
     * and a width, such as `"6.2f"`, together with the `fixedWidthFont`, keep the bar from moving as the
     * values change: shorter values are padded with spaces up to the width.
     */
    format?: string
    /** Formats the values at the ends, for what a `format` can't do (it's used instead of the `format`) */
    formatter?: (value: number) => string
    /**
     * When true, the values at the ends are in a monospace font, so that values with the same number of
     * characters are equally wide (default false: the page's font)
     */
    fixedWidthFont?: boolean
    /**
     * The number of colors, as the plot's `colorLevels`: shows the bar in that many steps, to match a plot with
     * only a few of them (default: a smooth bar)
     */
    colorLevels?: number
    /**
     * When given (e.g. "no data"), adds a key, with this label, for the cells without a value, which the 2D
     * heatmaps hatch
     */
    emptyLabel?: string
    /** The color of the hatching, as the plot's `emptyCellColor` (default: the plots' default) */
    emptyCellColor?: string
    style?: CSSProperties
}

// the gradient's stops (enough for any of d3's color scales to look smooth)
const STOPS = 16

// the width (px) of the key for the cells without a value
const EMPTY_KEY_WIDTH = 20

const defaultFormatter = (value: number): string => value.toLocaleString(undefined, {maximumSignificantDigits: 3})

const FIXED_WIDTH_FONT = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"

/**
 * A horizontal color bar: the bottom value, the bar (low to high, left to right), then the top value
 * and the label.
 */
export function ColorBar(props: Props): ReactElement {
    const {
        colorInterpolator,
        range: [min, max],
        label,
        width = 160,
        height = 10,
        color = "currentColor",
        fontSize = 11,
        format,
        formatter = format === undefined ? defaultFormatter : (value: number): string => formatNumber(value, format),
        fixedWidthFont = false,
        colorLevels,
        emptyLabel,
        emptyCellColor = EMPTY_CELL_COLOR,
        style,
    } = props
    // (without the punctuation in React's IDs, which would have to be escaped in the `url(#...)`)
    const id = `color-bar-${useId().replace(/\W/g, "")}`
    const steps = colorLevels === undefined ? undefined : Math.max(1, Math.floor(colorLevels))
    const valueStyle: CSSProperties = {
        fontVariantNumeric: "tabular-nums",
        // (keeps the spaces that pad a value to the format's width)
        whiteSpace: "pre",
        ...(fixedWidthFont ? {fontFamily: FIXED_WIDTH_FONT} : {}),
    }
    return (
        <span style={{display: "inline-flex", alignItems: "center", gap: 6, fontSize, color, ...style}}>
            <span style={valueStyle}>{formatter(min)}</span>
            <svg width={width} height={height} aria-hidden="true" style={{display: "block"}}>
                <defs>
                    <linearGradient id={id}>
                        {Array.from({length: STOPS}, (_, i) => (
                            <stop key={i} offset={i / (STOPS - 1)} stopColor={colorInterpolator(i / (STOPS - 1))}/>
                        ))}
                    </linearGradient>
                </defs>
                {steps === undefined ?
                    <rect width={width} height={height} fill={`url(#${id})`}/> :
                    Array.from({length: steps}, (_, i) => (
                        <rect
                            key={i}
                            x={i * width / steps}
                            width={width / steps}
                            height={height}
                            fill={colorInterpolator(steps > 1 ? i / (steps - 1) : 1)}
                            shapeRendering="crispEdges"
                        />
                    ))
                }
                {/* a faint outline, so that an end in the page's own color (e.g. white) shows */}
                <rect
                    x={0.5}
                    y={0.5}
                    width={Math.max(0, width - 1)}
                    height={Math.max(0, height - 1)}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity={0.3}
                />
            </svg>
            <span><span style={valueStyle}>{formatter(max)}</span>{label ? ` ${label}` : ""}</span>
            {emptyLabel !== undefined && <>
                <svg width={EMPTY_KEY_WIDTH} height={height} aria-hidden="true" style={{display: "block", marginLeft: 8}}>
                    <rect width={EMPTY_KEY_WIDTH} height={height} fill={emptyCellColor} fillOpacity={EMPTY_CELL_TINT_OPACITY}/>
                    {hatchLines([0, 0, EMPTY_KEY_WIDTH, height], EMPTY_CELL_LINE_SPACING).map(([x1, y1, x2, y2]) => (
                        <line key={x1} x1={x1} y1={y1} x2={x2} y2={y2} stroke={emptyCellColor} strokeOpacity={EMPTY_CELL_LINE_OPACITY}/>
                    ))}
                </svg>
                <span>{emptyLabel}</span>
            </>}
        </span>
    )
}

/** A {@link ColorBar} whose range follows a {@link RangeStore} (nothing until a range is reported) */
export function LiveColorBar(props: Omit<Props, "range"> & { store: RangeStore }): ReactElement | null {
    const {store, ...rest} = props
    const subscribe = useCallback((onChange: () => void) => store.subscribe(onChange), [store])
    const currentRange = useCallback(() => store.current(), [store])
    const range = useSyncExternalStore(subscribe, currentRange, currentRange)
    return range === undefined ? null : <ColorBar {...rest} range={range}/>
}
