import {type JSX} from "react";
import type {Theme} from "../../ui/Themes.ts";
import {DropDown, type DropDownOption} from "../../ui/DropDown.tsx";
import {SPEEDS} from "../options/speeds.ts";

const OPTIONS: Array<DropDownOption<string>> = Array.from(SPEEDS.keys()).map(name => ({value: name, label: `${name}×`}))

type Props = {
    theme: Theme
    speed: string
    handleSpeedChange: (speed: string) => void
}

/**
 * Drop-down for the speed of the simulation's clock, relative to real time, labeled "Clock Speed". It can be changed while
 * the chart is running.
 * @param props The theme, the selected speed's name (see `SPEEDS`), and the handler for a new selection
 * @return The labeled drop-down
 */
export function SpeedControl(props: Props): JSX.Element {
    const {theme, speed, handleSpeedChange} = props

    return (
        <label style={{color: theme.color}}>
            <DropDown
                theme={theme}
                name="speeds"
                options={OPTIONS}
                value={speed}
                onChange={handleSpeedChange}
            />
            <span style={{paddingLeft: 10}}>Clock Speed</span>
        </label>
    )
}
