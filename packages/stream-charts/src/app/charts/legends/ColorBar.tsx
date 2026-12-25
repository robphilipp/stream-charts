/*
    A color bar (a continuous color legend) for the heatmap. It needs no chart context, so it can sit anywhere near
    the chart.
 */
import {type CSSProperties, type ReactElement, useCallback, useId, useSyncExternalStore} from "react"
import type {RangeStore} from "./rangeStore"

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
    /** Formats the values at the ends (default: up to 3 significant figures) */
    formatter?: (value: number) => string
    style?: CSSProperties
}

// the gradient's stops (enough for any of d3's color scales to look smooth)
const STOPS = 16

const defaultFormatter = (value: number): string => value.toLocaleString(undefined, {maximumSignificantDigits: 3})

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
        formatter = defaultFormatter,
        style,
    } = props
    // (without the punctuation in React's IDs, which would have to be escaped in the `url(#...)`)
    const id = `color-bar-${useId().replace(/\W/g, "")}`
    return (
        <span style={{display: "inline-flex", alignItems: "center", gap: 6, fontSize, color, ...style}}>
            <span style={{fontVariantNumeric: "tabular-nums"}}>{formatter(min)}</span>
            <svg width={width} height={height} aria-hidden="true" style={{display: "block"}}>
                <defs>
                    <linearGradient id={id}>
                        {Array.from({length: STOPS}, (_, i) => (
                            <stop key={i} offset={i / (STOPS - 1)} stopColor={colorInterpolator(i / (STOPS - 1))}/>
                        ))}
                    </linearGradient>
                </defs>
                <rect width={width} height={height} fill={`url(#${id})`}/>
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
            <span style={{fontVariantNumeric: "tabular-nums"}}>{formatter(max)}{label ? ` ${label}` : ""}</span>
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
