### tutorial: writing your own tooltips

The tooltips page showed the tooltips that come with the library, and the formatters that tweak them. This tutorial goes further: we'll write tooltips from scratch, one for each of the five chart types. Along the way, you'll see exactly what each plot tells a tooltip about the thing under the mouse – which is most of what you need to know to show whatever you like.

As in the previous tutorial, the code imports the library from the `stream-charts` package. Every piece of it was tried out in place of the examples' own tooltips.

#### how a tooltip works

Three parts take part when the mouse moves over a chart:

1. **The plot** hit-tests the mouse against what it drew (a canvas has no per-shape mouse events, so the plot works it out). When the mouse is over something – a line, a spike, a point, a bar, or a band – it tells the `<Tooltip>`.
2. **The `<Tooltip>`** calls the *content provider* – a function that the tooltip's content registered with the chart.
3. **The content** (your component) turns what the provider is handed into something to show, and shows it.

The content provider is handed five things:

| argument      | what it is                                                                                     |
|---------------|------------------------------------------------------------------------------------------------|
| `seriesName`  | the name of the series under the mouse                                                         |
| `time`        | a number that depends on the plot – usually the time under the mouse (more on that below)     |
| `tooltipData` | `{series, metadata}`: the series' data, and extra information that depends on the plot        |
| `mouseCoords` | where the mouse is, relative to the chart's canvas                                             |
| `providerId`  | which *kind* of element is under the mouse, for a plot that has several (the bar plot)         |

When the mouse leaves the element, the chart calls the *mouse-leave handlers* that are registered with it, and the tooltip hides.

#### step 1: the library's `<TooltipContent>`

All tooltips need the same plumbing: register a content provider, hide on mouse-leave, and draw a box next to the mouse. The library does all of that in one component, `<TooltipContent>` – the same one the library's own tooltips are built on. You hand it two functions:

- **`capture`** turns what the plot hands over (the `seriesName`, `time`, `tooltipData`, and `providerId` from the table above) into your own *content* – any object you like. Return `undefined` to show nothing.
- **its children** – a function that renders that content (and is handed the tooltip's style, too).

```tsx
<TooltipContent<Datum, ScatterTooltipMetadata, {seriesName: string, count: number}>
    capture={(seriesName, _time, {series}) => ({seriesName, count: series.length})}
>
    {({seriesName, count}) => <div>{seriesName}: {count} points</div>}
</TooltipContent>
```

The three type parameters are the series' datum, the plot's metadata, and your content. Here's what `<TooltipContent>` does for you:

- **It registers the content provider.** The provider calls your `capture`, and keeps the content, along with where the mouse is. There's one content provider per chart, so registering replaces whatever was there before. It always calls your latest `capture`, however often your component re-renders.
- **It hides on mouse-leave.**
- **It draws the box in a [React portal](https://react.dev/reference/react-dom/createPortal)** on the page's `body`, and places it next to the mouse. The placement happens after the box has rendered, when its size is known, so a tooltip near the right edge flips to the left of the mouse instead of running off the chart. (For a tooltip that belongs somewhere else, its `topFor` property says where its top goes – the raster tooltip uses it to center itself on the spike's row.)
- **It uses the tooltip's style.** The box gets the colors, border, and font of the enclosing `<Tooltip>` (so it follows the theme, too). Its `style` property overrides parts of that, and `useTooltipStyle()` hands the style to any component inside.

So each chart's tooltip is a `capture` function and a bit of JSX. To use one, put it inside the `<Tooltip>`, in place of the library's content:

```tsx
<Tooltip visible={visibility.tooltip} style={{fontColor: theme.color, backgroundColor: theme.backgroundColor, borderColor: theme.color}}>
    <MyScatterTooltip/>
</Tooltip>
```

#### the scatter chart

The scatter plot hands the tooltip:

- `series` – all of the series' data (that the chart holds), as `{x, y}` points
- `metadata.points` – the points the tooltip is about. When the mouse is right on a point, that's `{kind: 'point', before, point, after}`. Otherwise, it's on the line between two points, and it's `{kind: 'segment', before, after}`.
- `time` – the time under the mouse

Our scatter tooltip shows the point (or the two points around the mouse), and the range of the series' values:

```tsx
import type {ReactElement} from "react";
import {TooltipContent, type Datum, type ScatterTooltipMetadata, type ScatterTooltipPoints} from "stream-charts";

type ScatterContent = {
    seriesName: string
    points: ScatterTooltipPoints
    // the smallest and largest values the series holds
    range: [min: number, max: number]
}

const format = (datum: Datum | undefined) => datum === undefined ? '–' : `${datum.x.toFixed(0)} ms, ${datum.y.toFixed(1)}`

export function MyScatterTooltip(): ReactElement {
    return (
        <TooltipContent<Datum, ScatterTooltipMetadata, ScatterContent>
            capture={(seriesName, _time, {series, metadata}) => {
                let min = Infinity
                let max = -Infinity
                for (let i = 0; i < series.length; i++) {
                    min = Math.min(min, series[i].y)
                    max = Math.max(max, series[i].y)
                }
                return {seriesName, points: metadata.points, range: [min, max]}
            }}
        >
            {({seriesName, points, range}) => (
                <>
                    <div style={{fontWeight: 600}}>{seriesName}</div>
                    {points.kind === 'point' ?
                        <div>point: {format(points.point)}</div> :
                        <div>between {format(points.before)} and {format(points.after)}</div>
                    }
                    <div>range: {range[0].toFixed(1)} to {range[1].toFixed(1)}</div>
                </>
            )}
        </TooltipContent>
    )
}
```

#### the raster chart

The raster plot hands the tooltip:

- `series` – just one datum: the spike under the mouse (`series[0]`)
- `metadata.spikes` – all of the neuron's spikes (that the chart holds)
- `time` – the time under the mouse

Our raster tooltip shows when the spike happened, and how many spikes the neuron fired in the second before it:

```tsx
import type {ReactElement} from "react";
import {TooltipContent, type Datum, type RasterTooltipMetadata} from "stream-charts";

type RasterContent = {
    neuron: string
    spike: Datum
    // the number of the neuron's spikes in the second before this one
    spikesInLastSecond: number
}

export function MyRasterTooltip(): ReactElement {
    return (
        <TooltipContent<Datum, RasterTooltipMetadata, RasterContent>
            capture={(neuron, _time, {series, metadata}) => {
                const spike = series[0]
                if (spike === undefined) return undefined
                let spikesInLastSecond = 0
                for (let i = 0; i < metadata.spikes.length; i++) {
                    const t = metadata.spikes[i].x
                    if (t < spike.x && t >= spike.x - 1000) spikesInLastSecond++
                }
                return {neuron, spike, spikesInLastSecond}
            }}
        >
            {({neuron, spike, spikesInLastSecond}) => (
                <>
                    <div style={{fontWeight: 600}}>{neuron}</div>
                    <div>fired at {spike.x.toFixed(0)} ms ({spike.y.toFixed(1)} mV)</div>
                    <div>{spikesInLastSecond} spikes in the second before</div>
                </>
            )}
        </TooltipContent>
    )
}
```

#### the heatmap chart

The heatmap plot hands the tooltip:

- `series` – just one datum: the cell under the mouse (`series[0]`). Its `x` is the *end* of the cell's time bin
- `metadata.cellStart` – the start of the cell's time bin
- `metadata.cells` – all of the row's cells (that the chart holds)
- `time` – the time under the mouse

Our heatmap tooltip shows the cell's rate, and how that compares to the neuron's highest one:

```tsx
import type {ReactElement} from "react";
import {TooltipContent, type Datum, type HeatmapTooltipMetadata} from "stream-charts";

type HeatmapContent = {
    neuron: string
    cell: Datum
    cellStart: number
    highest: number
}

export function MyHeatmapTooltip(): ReactElement {
    return (
        <TooltipContent<Datum, HeatmapTooltipMetadata, HeatmapContent>
            capture={(neuron, _time, {series, metadata}) => {
                const cell = series[0]
                if (cell === undefined) return undefined
                let highest = -Infinity
                for (let i = 0; i < metadata.cells.length; i++) {
                    // (a missing value is NaN)
                    const rate = metadata.cells[i].y
                    if (rate > highest) highest = rate
                }
                return {neuron, cell, cellStart: metadata.cellStart, highest}
            }}
        >
            {({neuron, cell, cellStart, highest}) => (
                <>
                    <div style={{fontWeight: 600}}>{neuron}</div>
                    <div>{cellStart.toFixed(0)} to {cell.x.toFixed(0)} ms</div>
                    <div>{cell.y.toFixed(1)} Hz ({(100 * cell.y / highest).toFixed(0)}% of its highest)</div>
                </>
            )}
        </TooltipContent>
    )
}
```

#### the 2D heatmap chart

The 2D heatmap plot hands the tooltip:

- `series` – just one datum: the cell under the mouse (`series[0]`). Its `ordinal` is the column's category, and its `value` is the cell's value
- `metadata.row` – all of the row's cells
- `metadata.column` – all of the column's cells

Our tooltip shows the cell's value, and its share of the row's total. (That's for values that aren't negative, such as counts.)

```tsx
import type {ReactElement} from "react";
import {TooltipContent, type HeatmapOrdinal2DTooltipMetadata, type OrdinalDatum} from "stream-charts";

type CellContent = {
    row: string
    column: string
    value: number
    total: number
}

export function MyHeatmap2DTooltip(): ReactElement {
    return (
        <TooltipContent<OrdinalDatum, HeatmapOrdinal2DTooltipMetadata, CellContent>
            capture={(row, _time, {series, metadata}) => {
                const cell = series[0]
                if (cell === undefined) return undefined
                const total = metadata.row.reduce(
                    // (a missing value is NaN)
                    (sum, {value}) => Number.isFinite(value) ? sum + value : sum,
                    0
                )
                return {row, column: cell.ordinal, value: cell.value, total}
            }}
        >
            {({row, column, value, total}) => (
                <>
                    <div style={{fontWeight: 600}}>{row} × {column}</div>
                    <div>{value.toFixed(1)} ({(100 * value / total).toFixed(0)}% of the row)</div>
                </>
            )}
        </TooltipContent>
    )
}
```

The plot updates a cell's datum in place when a new value arrives. So copy what you need from it in `capture`, as we do here, rather than holding on to the datum.

#### the XY heatmap chart

The XY heatmap plot hands the tooltip:

- `series` – the points in the cell under the mouse, each a `Continuous2DDatum`
- `metadata.cell` – the cell: its `x` and `y` (each `[start, end]`), its `value`, its `count` (the number of points), and the `time` of its latest point
- `metadata.row` and `metadata.column` – the cells of its row and of its column that have points in them

Our tooltip shows the cell's value, and the range of the values it was calculated from:

```tsx
import type {ReactElement} from "react";
import {TooltipContent, type Continuous2DDatum, type HeatmapContinuous2DTooltipMetadata} from "stream-charts";

type PlaceContent = {
    x: number
    y: number
    value: number
    lowest: number
    highest: number
}

export function MyHeatmapXYTooltip(): ReactElement {
    return (
        <TooltipContent<Continuous2DDatum, HeatmapContinuous2DTooltipMetadata, PlaceContent>
            capture={(_seriesNames, _time, {series, metadata}) => {
                const {x, y, value} = metadata.cell
                const values = series.map(point => point.value)
                return {
                    // (the middle of the cell)
                    x: (x[0] + x[1]) / 2,
                    y: (y[0] + y[1]) / 2,
                    value,
                    lowest: Math.min(...values),
                    highest: Math.max(...values),
                }
            }}
        >
            {({x, y, value, lowest, highest}) => (
                <>
                    <div style={{fontWeight: 600}}>around ({x.toFixed(2)}, {y.toFixed(2)})</div>
                    <div>{value.toFixed(2)} (from {lowest.toFixed(2)} to {highest.toFixed(2)})</div>
                </>
            )}
        </TooltipContent>
    )
}
```

The first argument of `capture` holds the names of all the series in the grid, separated by commas, because a cell's points can come from any of them.

#### the Poincaré chart

The Poincaré plot hands the tooltip:

- `series` – all of the series' iterates, each `{time, iterateN, iterateN_1}` (that is, `x[n]` and `x[n+1]`)
- `time` – the time of the point under the mouse. This is how you find it in the series.
- `metadata` – nothing (an empty object)

Our Poincaré tooltip shows which iterate the point is, its values, and how far it is from the diagonal (where `x[n+1] = x[n]`):

```tsx
import type {ReactElement} from "react";
import {TooltipContent, type IterateDatum, type NoTooltipMetadata} from "stream-charts";

type PoincareContent = {
    seriesName: string
    n: number
    point: IterateDatum
}

export function MyPoincareTooltip(): ReactElement {
    return (
        <TooltipContent<IterateDatum, NoTooltipMetadata, PoincareContent>
            capture={(seriesName, time, {series}) => {
                // the hovered point is the one at the time the plot handed us
                const n = series.findIndex(point => point.time === time)
                return n < 0 ? undefined : {seriesName, n, point: series[n]}
            }}
        >
            {({seriesName, n, point}) => (
                <>
                    <div style={{fontWeight: 600}}>{seriesName}, iterate {n}</div>
                    <div>x[n] = {point.iterateN.toFixed(4)}</div>
                    <div>x[n+1] = {point.iterateN_1.toFixed(4)}</div>
                    <div>{point.iterateN_1 > point.iterateN ? 'above' : 'below'} the diagonal
                        by {Math.abs(point.iterateN_1 - point.iterateN).toFixed(4)}</div>
                </>
            )}
        </TooltipContent>
    )
}
```

#### the bar chart

The bar plot is the one with several kinds of elements: the current value's line, the mean's line, the min/max bar, and the windowed versions of the last two. So it's the one that uses `providerId`. Each kind of element has its own ID, in `BAR_CHART_TOOLTIP_PROVIDER_IDS`. The bar plot hands the tooltip:

- `providerId` – the kind of element under the mouse
- `series` – all of the category's data (that the chart holds), as `{time, ordinal, value}`
- `metadata` – the data source's statistics, for every category: `valueStatsForSeries` (over all the data), and `windowedValueStatsForSeries` (over the window). Each has the `min`, `max`, `count`, `sum`, and `mean`.
- `time` – not a time at all, here: it's the *value* under the mouse (the bar chart's value axis)

Our bar tooltip says which element you're over, and shows the current value and the statistics:

```tsx
import type {ReactElement} from "react";
import {BAR_CHART_TOOLTIP_PROVIDER_IDS, TooltipContent, type OrdinalDatum, type OrdinalValueStats, type WindowedOrdinalStats} from "stream-charts";

// what each of the bar's elements is called, by its provider ID
const ELEMENT_NAMES = new Map<string, string>([
    [BAR_CHART_TOOLTIP_PROVIDER_IDS.currentValue, 'current value'],
    [BAR_CHART_TOOLTIP_PROVIDER_IDS.meanValue, 'mean'],
    [BAR_CHART_TOOLTIP_PROVIDER_IDS.minMax, 'min/max'],
    [BAR_CHART_TOOLTIP_PROVIDER_IDS.windowedMeanValue, 'windowed mean'],
    [BAR_CHART_TOOLTIP_PROVIDER_IDS.windowedMinMax, 'windowed min/max'],
])

type BarContent = {
    category: string
    element: string
    current: number | undefined
    all: OrdinalValueStats | undefined
    windowed: OrdinalValueStats | undefined
}

export function MyBarTooltip(): ReactElement {
    return (
        <TooltipContent<OrdinalDatum, WindowedOrdinalStats, BarContent>
            capture={(category, _value, {series, metadata}, providerId) => ({
                category,
                element: ELEMENT_NAMES.get(providerId ?? '') ?? 'bar',
                current: series.length > 0 ? series[series.length - 1].value : undefined,
                all: metadata.valueStatsForSeries.get(category),
                windowed: metadata.windowedValueStatsForSeries.get(category),
            })}
        >
            {({category, element, current, all, windowed}) => (
                <>
                    <div style={{fontWeight: 600}}>{category} – {element}</div>
                    {current !== undefined && <div>now: {current.toFixed(1)}</div>}
                    {all && <div>all: {all.min.value.toFixed(1)} to {all.max.value.toFixed(1)}, mean {all.mean.toFixed(1)}</div>}
                    {windowed && <div>window: {windowed.min.value.toFixed(1)} to {windowed.max.value.toFixed(1)}, mean {windowed.mean.toFixed(1)}</div>}
                </>
            )}
        </TooltipContent>
    )
}
```

#### the outlier chart

The outlier plot has two things to hover over: the bands, and the outliers (the points outside a band). It hands the tooltip:

- `metadata.datum` – the outlier under the mouse, as `{datum: {x, y}, bounds}`. It's only there for an outlier, not for a band.
- `metadata.upperMeasure` and `metadata.lowerMeasure` – the measures (for example, the probabilities) of the band's outer and inner edges. `upperMeasure` is missing for an outlier beyond the widest band.
- `metadata.bandIndex` and `metadata.pointsInBand` – which band it is (0 is the narrowest), and how many points are in it
- `series` – the series' data
- `time` – for an outlier, its time; for a band, the band's index

Our outlier tooltip tells you which band you're in, and, for an outlier, where it is:

```tsx
import type {ReactElement} from "react";
import {TooltipContent, type OutlierBandTooltipMetadata, type OutlierDatum} from "stream-charts";

type OutlierContent = {
    seriesName: string
    metadata: OutlierBandTooltipMetadata
}

export function MyOutlierTooltip(): ReactElement {
    return (
        <TooltipContent<OutlierDatum<readonly number[]>, OutlierBandTooltipMetadata, OutlierContent>
            capture={(seriesName, _time, {metadata}) => ({seriesName, metadata})}
        >
            {({seriesName, metadata: {datum, upperMeasure, pointsInBand}}) => (
                <>
                    <div style={{fontWeight: 600}}>{seriesName}</div>
                    {/* (only an outlier's point comes with a datum; a band doesn't) */}
                    {datum !== undefined && <div>outlier at {datum.datum.x.toFixed(0)} ms: {datum.datum.y.toFixed(2)}</div>}
                    <div>{upperMeasure === undefined ? 'outside every band' : `in the ${(upperMeasure * 100).toFixed(1)}% band`}</div>
                    <div>{pointsInBand} points in this band</div>
                </>
            )}
        </TooltipContent>
    )
}
```

The outlier chart also has a shortcut, which the tooltips page mentioned: put your own component inside the library's `<OutlierPlotTooltipContent>`, and it renders that instead of its own content. Your component gets what the tooltip shows, and the formatters, from the `useOutlierTooltip()` hook (see `MyOutlierTooltipContent` in `src/app/examples`).

#### the geo chart

The geo plot has two kinds of things to hover over, depending on its `mode`: the events, and a roll-up's aggregates. Its `metadata` says which, with its `kind`:

- `{kind: 'event', seriesName, datum}` – the event under the mouse: its `sensorId`, `latitude`, `longitude`, `time`, and `payload`.
- `{kind: 'aggregate', rollup, aggregate}` – the aggregate under the mouse, and its roll-up's name. The aggregate has its `count`, `sensorCount`, `values` (the measures, by name), `groups`, position, and time span.

```tsx
import {type ReactElement} from "react";
import {TooltipContent, type GeoDatum, type GeoTooltipMetadata} from "stream-charts";
import type {CellEvent} from "./dataproviders/cellTowerData";

export function MyGeoTooltip(): ReactElement {
    return (
        <TooltipContent<GeoDatum<CellEvent>, GeoTooltipMetadata<CellEvent>, GeoTooltipMetadata<CellEvent>>
            capture={(_seriesName, _time, {metadata}) => metadata}
        >
            {target => target.kind === 'event' ?
                <div>{target.datum.sensorId}: {target.datum.payload.kind === 'ping' ? `${target.datum.payload.signalStrength} dBm` : 'located'}</div> :
                <div>{target.aggregate.count} events from {target.aggregate.sensorCount} sensors</div>
            }
        </TooltipContent>
    )
}
```

The library's `<GeoPlotTooltipContent>` takes formatters for the position, the time, the payload, and the measures – and an `aggregateFormatter` that replaces its whole content for an aggregate – so you'll often not need your own.

#### things to know

- **Most tooltips only show while the chart is paused.** The scatter, raster, heatmap (both kinds), Poincaré, and bar plots don't hit-test while their data source is running, so there's nothing for a tooltip to do. (Chasing a moving line with the mouse isn't much fun anyway.) The outlier plot is one exception: its bands can be hovered while it streams, too. The geo plot is the other: its places don't move, so its events and aggregates can be hovered while it streams, and an open tooltip keeps up with the aggregate under a resting mouse.
- **The capture function runs on every mouse move.** Keep it quick. The series can hold thousands of points, so a loop over them is fine, but anything slower adds up.
- **Copy what you need out of the series.** The series is the data source's live data, which keeps changing as data arrives (and gets dropped). That's why the tooltips above pull out the values they show, rather than keeping the series around.
- **One tooltip per chart.** A chart has one content provider at a time, so put one tooltip component inside the `<Tooltip>`. When you need different content for different elements, switch on `providerId` (or on the metadata), as the bar and outlier tooltips do.
- **The highlighting is the plot's job.** The hovered line, spike, or point is highlighted by the plot, whatever the tooltip shows.

Next up: a full-featured scatter chart, from sensor data.
