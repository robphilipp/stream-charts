import {type JSX} from "react";
import type {AggregationName} from "stream-charts";
import type {Theme} from "../../ui/Themes.ts";
import {DropDown, type DropDownOption} from "../../ui/DropDown.tsx";
import {AGGREGATIONS} from "../options/aggregations.ts";

const OPTIONS: Array<DropDownOption<AggregationName>> = (Object.keys(AGGREGATIONS) as Array<AggregationName>)
    .map(name => ({value: name, label: AGGREGATIONS[name].label}))

type Props = {
    theme: Theme
    aggregation: AggregationName
    setAggregation: (aggregation: AggregationName) => void
}

/**
 * Drop-down for how a heatmap turns the points in a cell into the cell's value
 * @param props The theme, the aggregation, and the handler for changing it
 * @return The labeled drop-down
 */
export function AggregationControl(props: Props): JSX.Element {
    const {theme, aggregation, setAggregation} = props

    return (
        <label style={{color: theme.color}}>
            <DropDown theme={theme} name="aggregation" options={OPTIONS} value={aggregation} onChange={setAggregation}/>
            <span style={{paddingLeft: 10}}>Aggregation</span>
        </label>
    )
}
