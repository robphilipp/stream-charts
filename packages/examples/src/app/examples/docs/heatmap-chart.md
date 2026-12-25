### the heatmap chart

A heatmap plots *values* over time, like a scatter chart does, but shows them as colors rather than as the height of a line. Each series gets its own row, time is cut into bins, and each bin is a cell, colored by the series' value in that bin.

The heatmap is the one to reach for when there are too many series for lines, or too many events for a raster chart. A line chart of a thousand series is a hairball, and a raster chart of a thousand busy neurons is a gray blur. In a heatmap, you see at a glance which series are active together, and when.

#### what you're looking at

<figure>
    <img src="./images/heatmap-chart.png" alt="The heatmap example: thirty-two neurons, one per row, their firing rates as colors from black (low) to yellow (high), with bright diagonal stripes where a bump of activity travels down the rows, and a color bar above the chart">
    <figcaption>
        <b>Figure 8</b> The heatmap, with its color bar. Each row is a neuron, and each cell is its firing rate over 50 ms. The bright stripes are a bump of activity traveling down the rows.
    </figcaption>
</figure>

The example has thirty-two neurons, named "HC 1" through "HC 32", one per row. Every 50 ms (to start with), each neuron gets a new firing rate: how many spikes per second (Hz) it fired over that time. The neurons take turns: a bump of activity travels down the rows, once every four seconds, and starts over at the top when it runs off the bottom. All of it sits on a low, random background.

The rate belongs to the *whole* bin, rather than to a point in time. In the data, a point's time is the **end** of its bin, and the bin starts where the previous one ended. So the bins don't all have to be the same length.

Just as for the raster chart, the x-axis is time, and the y-axis is an *ordinal* (category) axis, with one category per neuron.

The **color bar**, above the chart, says which colors stand for which values.

#### controls just for this chart

<figure>
    <img src="./images/heatmap-controls.png" alt="The heatmap's expanded control panel, with the controls just for the heatmap outlined: the colors, and whether they follow the data" width="460px">
    <figcaption>
        <b>Figure 9</b> The heatmap's control panel, opened with the expand button. The outlined controls are just for the heatmap, and the rest are the common controls (see the common controls page).
    </figcaption>
</figure>

- **Colors** – The color scale: how a low value fades into a high one. *Wired to:* the plot's `colorInterpolator` property (and the color bar's). The scales come from [d3](https://d3js.org/d3-scale-chromatic/sequential), and any function that turns a number from 0 to 1 into a color will do.
- **colors follow the data** – When unchecked, the colors span a fixed range (0 to 43 Hz), so a color always means the same value. When checked, the top of the range follows the data that's in view. That's handy when you don't know beforehand how high the values go. *Wired to:* the plot's `valueDomain` property, which is left out when the box is checked.

When the colors follow the data, the top of the range is the 99th percentile of the values in view, rather than the highest one, so that a few extreme values don't leave everything else in the dark. (Set the plot's `autoScalePercentile` to change that.) It moves up as soon as there are higher values, and eases down when there aren't, so the colors don't flicker.

Try it: type `HC 16$` into the filter, check **colors follow the data**, and zoom in on a stretch where the neuron is quiet. The color bar's top drops from around 40 Hz to just a few Hz, and the random background shows up.

#### things to know when you use your own data

- **A missing bin isn't a gap.** A cell starts where the one before it ends, so if you leave a bin out, the next cell stretches back over it. To leave a hole, send the bin with `NaN` as its value.
- **The automatic range starts at 0.** For values that can be negative, set the `valueDomain`, and pick a diverging color scale (one with a neutral color in the middle).
- **The first cell of each row** has no previous one to tell where it starts, so the plot assumes it's as long as the second one. If you know better, set `cellDuration`.
- **The color bar isn't part of the chart.** `<ColorBar>` is a plain element that you put wherever you like, outside the `<Chart>`. To have it follow the automatic range, use a `<LiveColorBar>`: hand the same `RangeStore` to it and to the plot (its `report` function goes to the plot's `onValueRangeChange`), and only the color bar re-renders when the range changes.

#### where the code lives

The example (yours to copy, change, or ignore):
- `src/app/examples/StreamingHeatmapChart.tsx` – the control bar, the color bar, and the chart itself
- `src/app/examples/appstate/heatmapChartStore.ts` – the example's state, including its data source
- `src/app/examples/dataproviders/randomRateData.ts` – the firing-rate data generator
- `src/app/examples/controls/ColorScaleControl.tsx` – the controls for the colors

The library (what you'd use in your own application):
- `<Chart>`, `<ContinuousAxis>`, `<OrdinalAxis>`, `<EmptyAxis>`, `<HeatmapPlot>`, `<Tracker>`, `<Tooltip>` with `<HeatmapTooltipContent>`, and `<ColorBar>` or `<LiveColorBar>` with a `RangeStore`
- `TimeSeriesDataSource` – the same data source as the scatter and raster charts'; a cell is just a data point
