### the heatmap chart

A heatmap plots *values* over time, like a scatter chart does, but shows them as colors rather than as the height of a line. Each series gets its own row, time is cut into bins, and each bin is a cell, colored by the series' value in that bin.

The heatmap is the one to reach for when there are too many series for lines, or too many events for a raster chart. A line chart of a thousand series is a hairball, and a raster chart of a thousand busy neurons is a gray blur. In a heatmap, you see at a glance which series are active together, and when.

#### what you're looking at

<figure>
    <img src="./images/heatmap-chart.png" alt="The heatmap example: thirty-two rows of neurons, their firing rates over ten seconds as colors, forming broad, curved bands of high and low rates that drift down the rows, with a color bar above the chart">
    <figcaption>
        <b>Figure 8</b> The heatmap, with its color bar. Each row is a neuron, and each cell of the heatmap is its mean firing rate over 25 ms. The bands are waves of activity, passing over the neurons.
    </figcaption>
</figure>

The example simulates thirty-two neurons, named "HC 1" through "HC 32", as waves of activity pass over them. Their firing rates swing smoothly between 0 and 50 spikes a second (Hz).

They're the same waves as in the 2D heatmap (the next page), which shows them moving over a whole surface. Here, we stay at one place, the column of neurons down the middle of that surface, and look at what happens there over time. So this heatmap shows the waves' history, and the 2D heatmap shows where they are now.

There are two things to see:

- **The slanted bands** are a wave that travels down the rows. Each neuron peaks a little later than the one above it, so the band slants. The steeper the band, the faster the wave.
- **The curved bands** are ripples, spreading from a center that slowly wanders around the surface. They reach the nearest neurons first, and the ones above and below a little later, which bends the band.

The two add up, and take turns being the stronger one, so the pattern keeps changing.

The rate belongs to the *whole* bin, rather than to a point in time. In the data, a point's time is the **end** of its bin, and the bin starts where the previous one ended. So the bins don't all have to be the same length.

Just as for the raster chart, the x-axis is time, and the y-axis is an *ordinal* (category) axis, with one category per neuron.

The **color bar**, above the chart, says which colors stand for which values.

#### controls just for this chart

<figure>
    <img src="./images/heatmap-controls.png" alt="The heatmap's expanded control panel, with the controls just for the heatmap outlined: the bin size, the colors, and whether they follow the data" width="460px">
    <figcaption>
        <b>Figure 9</b> The heatmap's control panel, opened with the expand button. The outlined controls are just for the heatmap, and the rest are the common controls (see the common controls page).
    </figcaption>
</figure>

- **Bin Size (ms)** – The length of the time bins in which the spikes are counted (25 ms to start with, and at least 5 ms). It isn't the same as the **Update Rate**, which is how often the data arrives: an update hands over the bins that have ended since the last one, whether that's several, or none. Changing the bin size only affects the new data, so you can compare it with what's already in the chart. Like the update rate, it can only be changed while the chart is paused. *Wired to:* nothing in the library. The bins belong to the data, and the plot draws whatever bins it's handed.
- **Colors** – The color scale: how a low value fades into a high one. *Wired to:* the plot's `colorInterpolator` property (and the color bar's). The scales come from [d3](https://d3js.org/d3-scale-chromatic/sequential), and any function that turns a number from 0 to 1 into a color will do. "Daylight", which starts with white, is the example's own (see `src/app/examples/options/colorScales.ts`). Until you pick a scale, the example uses the one that suits the theme: Daylight for the light theme, and Magma for the dark one. That way, the low rates blend in with the background, and the high ones stand out.
- **colors follow the data** – When unchecked, the colors span a fixed range (0 to 50 Hz), so a color always means the same value. When checked, the top of the range follows the data that's in view. That's handy when you don't know beforehand how high the values go. *Wired to:* the plot's `valueDomain` property, which is left out when the box is checked.

When the colors follow the data, the top of the range is the 99th percentile of the values in view, rather than the highest one, so that a few extreme values don't leave everything else in the dark. (Set the plot's `autoScalePercentile` to change that.) It moves up as soon as there are higher values, and eases down when there aren't, so the colors don't flicker.

Try it: check **colors follow the data**, pause the chart, and zoom in on a stretch where the rates are low. The color bar's top drops, and differences that were too small to see show up.

#### how long should a bin be?

The example is a good place to try it. Let it run for a few seconds, pause, change the **Bin Size**, and run it again.

- With bins of **25 ms**, the waves are smooth. They take seconds to pass, so shorter bins only add more cells that look like their neighbors.
- With bins of **500 ms**, the waves are still there, but in blocks: you can tell where they are, but no longer exactly when they peak.
- With bins of **4000 ms**, most of the pattern is gone. A bin holds a whole wave or more, so the highs and lows average out.

So a bin should be a good deal shorter than the fastest thing you want to see. How much shorter depends on your data. These waves have no noise in them, but real measurements do, and the shorter the bin, the less there is to average it out. (When you count spikes, for example, one more or less makes a big difference in a very short bin.)

#### things to know when you use your own data

- **A missing bin isn't a gap.** A cell starts where the one before it ends, so if you leave a bin out, the next cell stretches back over it. To mark a bin as missing, send it with `NaN` as its value. The plot hatches it with gray lines, so that you can tell it from a low value, and the color bar's `emptyLabel` adds the key for that ("no data"). The plot's `emptyCellColor` sets the color of the lines (`'transparent'` turns them off).
- **The automatic range starts at 0.** For values that can be negative, set the `valueDomain`, and pick a diverging color scale (one with a neutral color in the middle).
- **The first cell of each row** has no previous one to tell where it starts, so the plot assumes it's as long as the second one. If you know better, set `cellDuration`.
- **The color bar isn't part of the chart.** `<ColorBar>` is a plain element that you put wherever you like, outside the `<Chart>`. To have it follow the automatic range, use a `<LiveColorBar>`: hand the same `RangeStore` to it and to the plot (its `report` function goes to the plot's `onValueRangeChange`), and only the color bar re-renders when the range changes. To keep it from moving as the numbers change, give the bar a `format` with a fixed number of decimals and a width (a [d3 format specifier](https://d3js.org/d3-format), such as `"6.2f"`), and set its `fixedWidthFont`, as the example does.

#### where the code lives

The example (yours to copy, change, or ignore):
- `src/app/examples/StreamingHeatmapChart.tsx` – the control bar, the color bar, and the chart itself
- `src/app/examples/appstate/heatmapChartStore.ts` – the example's state, including its data source
- `src/app/examples/dataproviders/waveRateData.ts` – the neurons' firing rates, in time bins, from the waves in `waveData.ts`
- `src/app/examples/controls/BinSizeControl.tsx` and `ColorScaleControl.tsx` – the controls for the bin size and the colors

The library (what you'd use in your own application):
- `<Chart>`, `<ContinuousAxis>`, `<OrdinalAxis>`, `<EmptyAxis>`, `<HeatmapPlot>`, `<Tracker>`, `<Tooltip>` with `<HeatmapTooltipContent>`, and `<ColorBar>` or `<LiveColorBar>` with a `RangeStore`
- `TimeSeriesDataSource` – the same data source as the scatter and raster charts'; a cell is just a data point
