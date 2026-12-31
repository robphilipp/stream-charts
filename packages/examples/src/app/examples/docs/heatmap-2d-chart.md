### the 2D heatmap chart

The heatmap on the previous page has time on its x-axis. This one has categories on *both* axes: each cell belongs to a row and a column, and its color shows the cell's latest points, turned into one value (their mean, for example). There's no time axis, so nothing scrolls. The cells stay put, and their colors change as the data streams in.

Use it for anything that's a table of numbers that keeps changing: the strengths of the connections *from* each neuron *to* each other one, how strongly each pair of sensors is correlated, or the load on each machine for each kind of job.

#### what you're looking at

<figure>
    <img src="./images/heatmap-2d-chart.png" alt="The 2D heatmap example: fifty rows by seventy-five columns of colored cells, forming curved bands of high and low values, with a color bar above the chart">
    <figcaption>
        <b>Figure 11</b> The 2D heatmap, with its color bar. Each cell's color is the height of the waves at its row and column. The hatched cells have no data.
    </figcaption>
</figure>

The example has fifty rows ("row 1" through "row 50") and seventy-five columns ("col 1" through "col 75"), so 3,750 cells. In each of them, there's a sensor that measures the height of waves on a surface, from -1 to 1. The sensors are read every 20 ms, and each cell shows the mean of the readings of the latest 50 ms, so of two or three of them. There are two sets of waves, added together: ripples that spread from a center that slowly wanders around the surface, and a wave that crosses it diagonally. They take turns being the stronger one.

Now and then, a sensor loses its connection for a moment. Then there are no readings for its cell, and it's hatched with gray lines: that's the "no data" in the color bar's key.

Click **Run** to set them in motion. (The heatmap on the previous page shows the same waves, as they pass over the column in the middle.)

#### getting a closer look

- **Zoom** by holding shift (or ctrl) and scrolling. Both axes zoom by the same amount, around the cell under the mouse.
- **Pan** by dragging, in any direction. You can't drag past the first or last row or column.
- **Hover** over a cell, with the chart paused and the **tooltip** on, to see its row, its column, its value, and its number of readings, along with the mean and highest value of the row and of the column, and a sparkline of the row's values.
- **Turn on the tracker**, and you get a crosshair, labelled with the row and the column.

The zoom is still there when you switch to another tab and come back. **Reset** clears it.

#### controls just for this chart

<figure>
    <img src="./images/heatmap-2d-controls.png" alt="The 2D heatmap's two control bars, the second one expanded, with its controls outlined" width="460px">
    <figcaption>
        <b>Figure 12</b> The 2D heatmap's two control bars. The second one, opened with its expand button, has the controls for the cells and their colors. The first one has the common controls (see the common controls page).
    </figcaption>
</figure>

- **Time Bin (ms)** – Which points count: those of the latest 50 ms, to start with. The bin ends at the latest reading, so it moves along as new ones arrive. Try 500 ms: the sensors' errors average out, but the waves smear out, too, because they move in the meantime. Or try 10 ms: half of the cells have no data, because the sensors are only read every 20 ms. *Wired to:* the plot's `timeBinSize` property.
- **Aggregation** – How the readings in a cell are turned into its value: their mean, to start with. (The XY heatmap's page lists the choices.) The fixed range of the colors only makes sense for values that are like the readings, so for the count, the sum, the variance, and the standard deviation, the colors always follow the data. *Wired to:* the plot's `aggregation` property.
- **Missing Data** – What to do about the cells without data: "Hatched" marks them with gray lines, and "Interpolated" fills them in from the cells around them (see the previous page). To see what that can do, set the time bin to 10 ms, so that half of the cells are missing. *Wired to:* the plot's `missingData` property.
- **Interpolation** – Whether to fill in the values between the cells' centers, for a smooth surface rather than rectangles. It's "None", "Linear", or "Smooth" (the next page has the details). Together with a small number of color levels, "Smooth" makes something like a contour plot. *Wired to:* the plot's `interpolation` property.
- **Color Levels** – The number of different colors. *Wired to:* the plot's `colorLevels` property (and the color bar's).
- **Colors** – The color scale, as for the heatmap: Daylight in the light theme, and Magma in the dark one, until you pick another. *Wired to:* the plot's `colorInterpolator` property (and the color bar's).
- **colors follow the data** – When unchecked, the colors span a fixed range (-1 to 1). When checked, the range follows the values of the cells in view. *Wired to:* the plot's `valueDomain` property, which is left out when the box is checked.

The **drop-after** control sets how long the chart holds the readings. You won't see a difference, because only those of the time bin count, but the longer it holds them, the further you can stretch the time bin while the chart is paused. (The example holds them for at least the length of the time bin. And it makes some 190,000 of them a second, so "Keep All" fills up the memory in no time.)

There's no **Cadence**, because there's no time axis to move.

The **RegEx filter** matches the names of the *rows*. Try `[05]$`, which leaves every fifth row. The other rows keep their places, and are left blank.

#### things to know when you use your own data

- **A series is a row.** The series' name is the row's category, and each of its points is an `OrdinalDatum`: `ordinal` is the column's category, along with the point's `time` and `value`. Create one with `ordinalDatumOf(time, column, value)`. Leave out the `value` when a point is just something that happened, and it's 1.
- **Send the points as they are.** The plot turns them into cells. A cell can have any number of points, or none.
- **A cell shows the points of the latest time bin**: the plot's `timeBinSize`, up to the latest point of all the rows. So a cell has no data once there hasn't been a point for it for that long. If your cells don't all change with each update, use a time bin that's longer than the time between two points of a cell.
- **Let the data source drop the old points.** Set its `dropDataAfter` to the time bin, or longer. If it's shorter, the plot misses points, and without it, the source keeps every point.
- **The axes decide what's shown, and in which order.** Values for a category that isn't in its axis' `categories` aren't drawn.
- **Every row needs a series from the start.** Like the other data sources, this one ignores new values for a series that wasn't in its initial data. The series can be empty, though: `emptySeriesFor(rows)` creates them.
- **A cell without data is hatched** with gray lines, and so is one whose value isn't a number, so that you can tell missing values from low ones. The plot's `emptyCellColor` sets the color of the lines (`'transparent'` turns them off), and the color bar's `emptyLabel` adds a key for them.
- **Interpolate only when the order means something.** The waves are on a surface, so there is something between two columns, and a missing cell is like its neighbors. Usually, there's nothing between two categories, and neighbors have nothing to do with each other. Then leave the `interpolation` off, and the `missingData` hatched.
- **The automatic range starts at 0**, unless there are negative values in view. Then its bottom follows the data, too.
- **Mind the labels.** An axis draws the label of every category, whether or not there's room. The example uses a small font, and turns the columns' labels by 90 degrees (see the axes' `axisTickStyle`).

#### where the code lives

The example (yours to copy, change, or ignore):
- `src/app/examples/StreamingHeatmapOrdinal2DChart.tsx` – the control bar, the color bar, and the chart itself
- `src/app/examples/appstate/heatmapOrdinal2DChartStore.ts` – the example's state, including its data source
- `src/app/examples/dataproviders/waveData.ts` – the waves, and the sensors that measure them
- `src/app/examples/controls/TimeBinControl.tsx`, `AggregationControl.tsx`, `CellInterpolationControl.tsx`, and `ColorScaleControl.tsx` – the controls for the cells and their colors

The library (what you'd use in your own application):
- `<Chart>`, two `<OrdinalAxis>`es, `<HeatmapPlotOrdinal2D>`, `<Tracker>`, `<Tooltip>` with `<HeatmapOrdinal2DTooltipContent>`, and `<ColorBar>` or `<LiveColorBar>` with a `RangeStore`
- `Ordinal2DDataSource`, which holds the points, and `ordinal2DChartDataOf`, which creates the data it takes
