import {type JSX} from "react";
import type {Theme} from "../../ui/Themes.ts";
import {DropDown, type DropDownOption} from "../../ui/DropDown.tsx";
import Checkbox from "../../ui/Checkbox.tsx";
import {COLOR_SCALES, type ColorScaleName} from "../options/colorScales.ts";

const OPTIONS: Array<DropDownOption<ColorScaleName>> = (Object.keys(COLOR_SCALES) as Array<ColorScaleName>)
    .map(name => ({value: name, label: COLOR_SCALES[name][0]}))

type Props = {
    theme: Theme
    colorScale: ColorScaleName
    setColorScale: (colorScale: ColorScaleName) => void
    // whether the top of the colors follows the data (rather than being fixed)
    autoScale: boolean
    setAutoScale: (autoScale: boolean) => void
}

/**
 * Drop-down for a heatmap's color scale, and a checkbox for whether the colors' range follows the data
 * @param props The theme, the color scale, whether its range follows the data, and the handlers for
 * changing them
 * @return The drop-down and the checkbox
 */
export function ColorScaleControl(props: Props): JSX.Element {
    const {theme, colorScale, setColorScale, autoScale, setAutoScale} = props

    return (
        <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
            <label style={{color: theme.color}}>
                <DropDown
                    theme={theme}
                    name="color-scale"
                    options={OPTIONS}
                    value={colorScale}
                    onChange={setColorScale}
                />
                <span style={{paddingLeft: 10}}>Colors</span>
            </label>
            <Checkbox
                checked={autoScale}
                label="colors follow the data"
                backgroundColor={theme.backgroundColor}
                borderColor={theme.color}
                labelColor={theme.color}
                onChange={() => setAutoScale(!autoScale)}
            />
        </div>
    )
}
