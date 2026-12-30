import {type JSX} from "react";
import type {ErrorDisplay} from "stream-charts";
import type {Theme} from "../../ui/Themes.ts";
import {DropDown, type DropDownOption} from "../../ui/DropDown.tsx";
import {ERROR_DISPLAYS} from "../options/errorDisplays.ts";

const OPTIONS: Array<DropDownOption<ErrorDisplay>> = (Object.keys(ERROR_DISPLAYS) as Array<ErrorDisplay>)
    .map(name => ({value: name, label: ERROR_DISPLAYS[name]}))

type Props = {
    theme: Theme
    errorDisplay: ErrorDisplay
    setErrorDisplay: (errorDisplay: ErrorDisplay) => void
}

/**
 * Drop-down for how the errors of the points are shown (as bars, as an area, or not at all)
 * @param props The theme, how the errors are shown, and the handler for changing it
 * @return The labeled drop-down
 */
export function ErrorDisplayControl(props: Props): JSX.Element {
    const {theme, errorDisplay, setErrorDisplay} = props

    return (
        <label style={{color: theme.color}}>
            <DropDown theme={theme} name="error-display" options={OPTIONS} value={errorDisplay} onChange={setErrorDisplay}/>
            <span style={{paddingLeft: 10}}>Errors</span>
        </label>
    )
}
