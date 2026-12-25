import {type JSX} from "react";
import type {Theme} from "../../ui/Themes.ts";
import {NumberControl} from "./NumberControl.tsx";

// the shortest bin (ms): shorter ones make for a great many cells, narrower than a pixel
const MIN_BIN_SIZE = 5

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

    return (
        <NumberControl
            theme={theme}
            label="Bin Size (ms)"
            value={binSize}
            onChange={handleBinSizeChange}
            min={MIN_BIN_SIZE}
            integer={true}
            disabled={disabled}
        />
    )
}
