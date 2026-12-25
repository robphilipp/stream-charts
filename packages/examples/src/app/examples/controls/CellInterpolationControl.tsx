import {type JSX} from "react";
import type {CellInterpolation} from "stream-charts";
import type {Theme} from "../../ui/Themes.ts";
import {DropDown, type DropDownOption} from "../../ui/DropDown.tsx";
import {CELL_INTERPOLATIONS} from "../options/cellInterpolations.ts";

const OPTIONS: Array<DropDownOption<CellInterpolation>> = (Object.keys(CELL_INTERPOLATIONS) as Array<CellInterpolation>)
    .map(name => ({value: name, label: CELL_INTERPOLATIONS[name]}))

type Props = {
    theme: Theme
    interpolation: CellInterpolation
    setInterpolation: (interpolation: CellInterpolation) => void
}

/**
 * Drop-down for how a heatmap fills in the values between the centers of its cells
 * @param props The theme, the interpolation, and the handler for changing it
 * @return The labeled drop-down
 */
export function CellInterpolationControl(props: Props): JSX.Element {
    const {theme, interpolation, setInterpolation} = props

    return (
        <label style={{color: theme.color}}>
            <DropDown theme={theme} name="cell-interpolation" options={OPTIONS} value={interpolation} onChange={setInterpolation}/>
            <span style={{paddingLeft: 10}}>Interpolation</span>
        </label>
    )
}
