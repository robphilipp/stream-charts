### the heatmap chart

A heatmap plots *values* over time, like a scatter chart does, but shows them as colors rather than as the height of a line. Each series gets its own row, time is cut into bins, and each bin is a cell. You hand the plot the points, and it puts them into the bins, and turns the points in each cell into one value (their mean, for example), which sets the cell's color.

The heatmap is the one to reach for when there are too many series for lines, or too many events for a raster chart. A line chart of a thousand series is a hairball, and a raster chart of a thousand busy neurons is a gray blur. In a heatmap, you see at a glance which series are active together, and when.

#### what you're looking at

<figure>
    <img src="./images/heatmap-chart.png" alt="The heatmap example: thirty-two rows of neurons, their firing rates over ten seconds as colors, forming broad, curved bands of high and low rates that drift down the rows, with a color bar above the chart">
    <figcaption>
        <b>Figure 9</b> The heatmap, with its color bar. Each row is a neuron, and each cell of the heatmap is the mean of the readings of its firing rate over 25 ms. The bands are waves of activity, passing over the neurons.
    </figcaption>
</figure>

The example simulates thirty-two neurons, named "HC 1" through "HC 32", as waves of activity pass over them. Their firing rates swing smoothly between 0 and 50 spikes a second (Hz). Each neuron has a probe that reads its rate every 10 ms, a little imprecisely, so there are two or three readings in each cell.

Now and then, a probe loses contact for a while, and then there are no readings to put into the cells. Those cells are hatched with gray lines: that's the "no data" in the color bar's key.

They're the same waves as in the 2D heatmap (the next page), which shows them moving over a whole surface. Here, we stay at one place, the column of neurons down the middle of that surface, and look at what happens there over time. So this heatmap shows the waves' history, and the 2D heatmap shows where they are now.

There are two things to see:

- **The slanted bands** are a wave that travels down the rows. Each neuron peaks a little later than the one above it, so the band slants. The steeper the band, the faster the wave.
- **The curved bands** are ripples, spreading from a center that slowly wanders around the surface. They reach the nearest neurons first, and the ones above and below a little later, which bends the band.

The two add up, and take turns being the stronger one, so the pattern keeps changing.

Just as for the raster chart, the x-axis is time, and the y-axis is an *ordinal* (category) axis, with one category per neuron.

The **color bar**, above the chart, says which colors stand for which values.

#### controls just for this chart

<figure>
    <img src="./images/heatmap-controls.png" alt="The heatmap's two control bars, the second one expanded, with its controls outlined" width="460px">
    <figcaption>
        <b>Figure 10</b> The heatmap's two control bars. The second one, opened with its expand button, has the controls for the cells and their colors. The first one has the common controls (see the common controls page).
    </figcaption>
</figure>

- **Time Bin (ms)** – The length of the time bins, and so the width of the cells (25 ms to start with, and at least 5 ms). The chart holds the readings themselves, so changing it changes all the cells at once, also while the chart is running. It has nothing to do with the **Update Rate**, which is how often new readings arrive. *Wired to:* the plot's `timeBinSize` property.
- **Aggregation** – How the readings in a cell are turned into its value: their mean, to start with. (The XY heatmap's page lists the choices.) The fixed range of the colors only makes sense for values that are like the readings, so for the count, the sum, the variance, and the standard deviation, the colors always follow the data. *Wired to:* the plot's `aggregation` property.
- **Missing Data** – What to do about the cells without data: "Hatched" marks them with gray lines, and "Interpolated" fills them in from the cells around them. See below. *Wired to:* the plot's `missingData` property.
- **Colors** – The color scale: how a low value fades into a high one. *Wired to:* the plot's `colorInterpolator` property (and the color bar's). The scales come from [d3](https://d3js.org/d3-scale-chromatic/sequential), and any function that turns a number from 0 to 1 into a color will do. "Daylight", which starts with white, is the example's own (see `src/app/examples/options/colorScales.ts`). Until you pick a scale, the example uses the one that suits the theme: Daylight for the light theme, and Magma for the dark one. That way, the low rates blend in with the background, and the high ones stand out.
- **colors follow the data** – When unchecked, the colors span a fixed range (0 to 50 Hz), so a color always means the same value. When checked, the top of the range follows the data that's in view. That's handy when you don't know beforehand how high the values go. *Wired to:* the plot's `valueDomain` property, which is left out when the box is checked.

When the colors follow the data, the top of the range is the 99th percentile of the values in view, rather than the highest one, so that a few extreme values don't leave everything else in the dark. (Set the plot's `autoScalePercentile` to change that.) It moves up as soon as there are higher values, and eases down when there aren't, so the colors don't flicker.

Try it: check **colors follow the data**, pause the chart, and zoom in on a stretch where the rates are low. The color bar's top drops, and differences that were too small to see show up.

#### how long should a bin be?

The example is a good place to try it. Let it run for a few seconds, and change the **Time Bin**.

- With bins of **25 ms**, you see the waves, and also some of the probes' errors: each cell is a little lighter or darker than its neighbors.
- With bins of **200 ms**, there are twenty readings in each cell, so their errors average out. The waves are still there, but in blocks.
- With bins of **4000 ms**, most of the pattern is gone. A bin holds a whole wave or more, so the highs and lows average out, too.
- With bins of **5 ms**, half of the cells have no data, because the probes are only read every 10 ms. (The cells are narrower than a pixel, so zoom in on the time axis to see the gaps.)

So a bin should be a good deal shorter than the fastest thing you want to see, and long enough to have some points in it.

#### filling in missing data

Set **Missing Data** to "Interpolated", and the gaps disappear. All three heatmaps can do this. A cell without data gets a value from the nearest cells that do have data, before and after it in its row, and above and below it in its column. The closer a cell is, the more it counts.

It's an educated guess, though, and not a measurement:

- **It only fills in what's between cells with data.** A cell needs data on both sides of it, in its row or in its column. The others, such as those of the top row's probe while it's still out of contact, stay hatched.
- **The tooltip tells you.** Hover over a cell that's been filled in, and it says "no data (interpolated)". Such cells don't count for the row's mean and highest value.
- **Don't use it to count events.** When the aggregation is a count or a sum of events, a cell without points means that nothing happened there. Filling it in would make up events.
- **The order of the rows has to mean something.** The neurons here are next to each other, and so are their rates. If your rows are in no particular order, the ones above and below say nothing about a missing cell, and it's better to leave it hatched.

#### things to know when you use your own data

- **Send the points as they are.** A point is a `Datum`, `{x, y}`: its time and its value. The plot does the binning. A cell can have any number of points, or none.
- **The bins start at the multiples of their length.** With bins of 25 ms, there's one from 0 to 25, and one from 25 to 50. A point on an edge is in the later one. If each row has only about one point for each bin, two of them can fall into the same one, and none into the next. Longer bins prevent that.
- **A cell without data is hatched**, so that you can tell it from one with a low value. That goes for any bin in which the row has no points, or whose value isn't a number, between the first and the latest point of all the rows. So a row that has gone quiet is hatched, too. The latest bin is still filling up, so it isn't hatched. The color bar's `emptyLabel` adds the key ("no data"), and the plot's `emptyCellColor` sets the color of the lines (`'transparent'` turns them off).
- **No points isn't zero.** If your points are events, and you count them with `aggregation="count"`, then a cell in which nothing happened has no data, rather than a count of 0.
- **The automatic range starts at 0.** For values that can be negative, set the `valueDomain`, and pick a diverging color scale (one with a neutral color in the middle).
- **The color bar isn't part of the chart.** `<ColorBar>` is a plain element that you put wherever you like, outside the `<Chart>`. To have it follow the automatic range, use a `<LiveColorBar>`: hand the same `RangeStore` to it and to the plot (its `report` function goes to the plot's `onValueRangeChange`), and only the color bar re-renders when the range changes. To keep it from moving as the numbers change, give the bar a `format` with a fixed number of decimals and a width (a [d3 format specifier](https://d3js.org/d3-format), such as `"6.2f"`), and set its `fixedWidthFont`, as the example does.

#### where the code lives

The example (yours to copy, change, or ignore):
- `src/app/examples/StreamingHeatmapChart.tsx` – the control bar, the color bar, and the chart itself
- `src/app/examples/appstate/heatmapChartStore.ts` – the example's state, including its data source
- `src/app/examples/dataproviders/waveRateData.ts` – the readings of the neurons' firing rates, from the waves in `waveData.ts`
- `src/app/examples/controls/TimeBinControl.tsx`, `AggregationControl.tsx`, and `ColorScaleControl.tsx` – the controls for the time bin, the aggregation, and the colors

The library (what you'd use in your own application):
- `<Chart>`, `<ContinuousAxis>`, `<OrdinalAxis>`, `<EmptyAxis>`, `<HeatmapPlot>`, `<Tracker>`, `<Tooltip>` with `<HeatmapTooltipContent>`, and `<ColorBar>` or `<LiveColorBar>` with a `RangeStore`
- `TimeSeriesDataSource` – the same data source as the scatter and raster charts'
