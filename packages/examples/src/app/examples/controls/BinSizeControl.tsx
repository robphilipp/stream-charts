import {type CSSProperties, type JSX, useState} from "react";
import type {Theme} from "../../ui/Themes.ts";

// the shortest bin (ms): shorter ones make for a great many cells, narrower than a pixel
const MIN_BIN_SIZE = 5

/**
 * The style of the text field: the theme's colors (the disabled ones, when it's disabled)
 * @param theme The theme
 * @param disabled Whether the field is disabled
 * @return The text field's style
 */
const inputStyle = (theme: Theme, disabled: boolean): CSSProperties => ({
    backgroundColor: disabled ? theme.disabledBackgroundColor : theme.backgroundColor,
    outlineStyle: 'none',
    borderColor: disabled ? theme.disabledColor : theme.color,
    borderStyle: 'solid',
    borderWidth: 1,
    borderRadius: 3,
    color: disabled ? theme.disabledColor : theme.color,
    fontSize: 12,
    padding: 4,
    height: 20,
    width: 40,
})

type Props = {
    theme: Theme
    // the length of the time bins (ms)
    binSize: number
    handleBinSizeChange: (binSize: number) => void
    disabled: boolean
}

/**
 * Text field for the length of a heatmap's time bins (in milliseconds, at least 5). Only meant to be
 * changed while the chart isn't running (see the `disabled` prop).
 * @param props The theme, the bin size, the handler for a new (valid) bin size, and whether the field
 * is disabled
 * @return The labeled text field
 */
export function BinSizeControl(props: Props): JSX.Element {
    const {theme, binSize, handleBinSizeChange, disabled} = props

    // holds the raw text, and keeps it in sync with the bin size (see DataUpdateRateControl)
    const [text, setText] = useState<string>(String(binSize))
    const [prevBinSize, setPrevBinSize] = useState<number>(binSize)
    if (binSize !== prevBinSize) {
        setPrevBinSize(binSize)
        setText(String(binSize))
    }

    function handleChange(value: string): void {
        setText(value)
        const parsed = Number(value)
        if (Number.isInteger(parsed) && parsed >= MIN_BIN_SIZE) {
            handleBinSizeChange(parsed)
        }
    }

    return (
        <label style={{
            color: disabled ? theme.disabledColor : theme.color,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
        }}>
            Bin Size (ms)
            <input
                type="text"
                value={text}
                onChange={event => handleChange(event.currentTarget.value)}
                // (goes back to the bin size in use when what was typed isn't valid)
                onBlur={() => setText(String(binSize))}
                style={inputStyle(theme, disabled)}
                disabled={disabled}
            />
        </label>
    )
}
