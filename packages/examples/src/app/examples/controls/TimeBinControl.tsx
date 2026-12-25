import {type JSX} from "react";
import type {Theme} from "../../ui/Themes.ts";
import {NumberControl} from "./NumberControl.tsx";

// the shortest time bin (ms): shorter ones hold hardly any points
const MIN_TIME_BIN_SIZE = 5

type Props = {
    theme: Theme
    // the length of the time bins (ms)
    timeBinSize: number
    setTimeBinSize: (timeBinSize: number) => void
}

/**
 * Text field for the length of a heatmap's time bins (in milliseconds, at least 5)
 * @param props The theme, the time bin's length, and the handler for a new (valid) one
 * @return The labeled text field
 */
export function TimeBinControl(props: Props): JSX.Element {
    const {theme, timeBinSize, setTimeBinSize} = props

    return (
        <NumberControl
            theme={theme}
            label="Time Bin (ms)"
            value={timeBinSize}
            onChange={setTimeBinSize}
            min={MIN_TIME_BIN_SIZE}
            integer={true}
        />
    )
}
