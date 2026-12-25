import {type JSX} from "react";
import type {MissingDataPolicy} from "stream-charts";
import type {Theme} from "../../ui/Themes.ts";
import {DropDown, type DropDownOption} from "../../ui/DropDown.tsx";
import {MISSING_DATA_POLICIES} from "../options/missingData.ts";

const OPTIONS: Array<DropDownOption<MissingDataPolicy>> = (Object.keys(MISSING_DATA_POLICIES) as Array<MissingDataPolicy>)
    .map(name => ({value: name, label: MISSING_DATA_POLICIES[name]}))

type Props = {
    theme: Theme
    missingData: MissingDataPolicy
    setMissingData: (missingData: MissingDataPolicy) => void
}

/**
 * Drop-down for what a heatmap does about cells without data
 * @param props The theme, the policy, and the handler for changing it
 * @return The labeled drop-down
 */
export function MissingDataControl(props: Props): JSX.Element {
    const {theme, missingData, setMissingData} = props

    return (
        <label style={{color: theme.color}}>
            <DropDown theme={theme} name="missing-data" options={OPTIONS} value={missingData} onChange={setMissingData}/>
            <span style={{paddingLeft: 10}}>Missing Data</span>
        </label>
    )
}
