import {type CSSProperties, type JSX, useState} from "react";
import type {Theme} from "../../ui/Themes.ts";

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
    label: string
    value: number
    onChange: (value: number) => void
    // the smallest value
    min: number
    // whether only whole numbers are valid
    integer?: boolean
    disabled?: boolean
}

/**
 * Text field for a number
 * @param props The theme, the label, the number, the handler for a new (valid) one, which ones are valid, and
 * whether the field is disabled
 * @return The labeled text field
 */
export function NumberControl(props: Props): JSX.Element {
    const {theme, label, value, onChange, min, integer = false, disabled = false} = props

    // holds the raw text, and keeps it in sync with the number (see DataUpdateRateControl)
    const [text, setText] = useState<string>(String(value))
    const [prevValue, setPrevValue] = useState<number>(value)
    if (value !== prevValue) {
        setPrevValue(value)
        // (but leaves alone what's being typed: "1.0" is the number 1, and on its way to being 1.05)
        if (Number(text) !== value) setText(String(value))
    }

    function handleChange(typed: string): void {
        setText(typed)
        const parsed = Number(typed)
        if ((integer ? Number.isInteger(parsed) : Number.isFinite(parsed)) && parsed >= min) {
            onChange(parsed)
        }
    }

    return (
        <label style={{
            color: disabled ? theme.disabledColor : theme.color,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
        }}>
            {label}
            <input
                type="text"
                value={text}
                onChange={event => handleChange(event.currentTarget.value)}
                // (goes back to the number in use when what was typed isn't valid)
                onBlur={() => setText(String(value))}
                style={inputStyle(theme, disabled)}
                disabled={disabled}
            />
        </label>
    )
}
