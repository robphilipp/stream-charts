### the 2D heatmap chart

The heatmap on the previous page has time on its x-axis. This one has categories on *both* axes: each cell belongs to a row and a column, and its color shows the cell's latest value. There's no time axis, so nothing scrolls. The cells stay put, and their colors change as the data streams in.

Use it for anything that's a table of numbers that keeps changing: the strengths of the connections *from* each neuron *to* each other one, how strongly each pair of sensors is correlated, or the load on each machine for each kind of job.

#### what you're looking at

<figure>
    <img src="./images/heatmap-2d-chart.png" alt="The 2D heatmap example: fifty rows by seventy-five columns of colored cells, forming curved bands of high and low values, with a color bar above the chart">
    <figcaption>
        <b>Figure 10</b> The 2D heatmap, with its color bar. Each cell's color is the height of the waves at its row and column.
    </figcaption>
</figure>

The example has fifty rows ("row 1" through "row 50") and seventy-five columns ("col 1" through "col 75"), so 3,750 cells, and by default every one of them gets a new value every 25 ms. The values are the heights of waves on a surface, from -1 to 1. There are two sets of waves, added together: ripples that spread from a center that slowly wanders around the surface, and a wave that crosses it diagonally. They take turns being the stronger one.

Click **Run** to set them in motion. (The heatmap on the previous page shows the same waves, as they pass over the column in the middle.)

#### getting a closer look

- **Zoom** by holding shift (or ctrl) and scrolling. Both axes zoom by the same amount, around the cell under the mouse.
- **Pan** by dragging, in any direction. You can't drag past the first or last row or column.
- **Hover** over a cell, with the chart paused and the **tooltip** on, to see its row, its column, and its value, along with the mean and highest value of the row and of the column, and a sparkline of the row's values.
- **Turn on the tracker**, and you get a crosshair, labelled with the row and the column.

The zoom is still there when you switch to another tab and come back. **Reset** clears it.

#### controls just for this chart

<figure>
    <img src="./images/heatmap-2d-controls.png" alt="The 2D heatmap's expanded control panel, with the controls for its interpolation and its colors outlined" width="460px">
    <figcaption>
        <b>Figure 11</b> The 2D heatmap's control panel, opened with the expand button. The outlined controls are for the interpolation and the colors. The rest are the common controls (see the common controls page).
    </figcaption>
</figure>

- **Interpolation** – Whether to fill in the values between the cells' centers, for a smooth surface rather than rectangles. It's "None", "Linear", or "Smooth" (the next page has the details). Together with a small number of color levels, "Smooth" makes something like a contour plot. *Wired to:* the plot's `interpolation` property.
- **Color Levels** – The number of different colors. *Wired to:* the plot's `colorLevels` property (and the color bar's).
- **Colors** – The color scale, as for the heatmap: Daylight in the light theme, and Magma in the dark one, until you pick another. *Wired to:* the plot's `colorInterpolator` property (and the color bar's).
- **colors follow the data** – When unchecked, the colors span a fixed range (-1 to 1). When checked, the range follows the values of the cells in view. *Wired to:* the plot's `valueDomain` property, which is left out when the box is checked.

There's no **drop-after** control, because there's no old data to drop: a cell's new value replaces its previous one. And there's no **Cadence**, because there's no time axis to move.

The **RegEx filter** matches the names of the *rows*. Try `[05]$`, which leaves every fifth row. The other rows keep their places, and are left blank.

#### things to know when you use your own data

- **A series is a row.** The series' name is the row's category, and each of its points is an `OrdinalDatum`: `ordinal` is the column's category, and `value` is the cell's value.
- **Send only what changed.** The data source keeps the latest value of each cell, so an update needs to hold only the cells with new values.
- **The axes decide what's shown, and in which order.** Values for a category that isn't in its axis' `categories` aren't drawn.
- **Every row needs a series from the start.** Like the other data sources, this one ignores new values for a series that wasn't in its initial data. The series can be empty, though: `emptySeriesFor(rows)` creates them.
- **A cell without a value is hatched** with gray lines, and so is one whose value is `NaN`, so that you can tell missing values from low ones. The plot's `emptyCellColor` sets the color of the lines (`'transparent'` turns them off), and the color bar's `emptyLabel` adds a key for them.
- **Interpolate only when the order means something.** The waves are on a surface, so there is something between two columns. Usually, there's nothing between two categories, and a smooth surface would suggest that there is. Then leave the `interpolation` off.
- **The automatic range starts at 0**, unless there are negative values in view. Then its bottom follows the data, too.
- **Mind the labels.** An axis draws the label of every category, whether or not there's room. The example uses a small font, and turns the columns' labels by 90 degrees (see the axes' `axisTickStyle`).

#### where the code lives

The example (yours to copy, change, or ignore):
- `src/app/examples/StreamingHeatmapOrdinal2DChart.tsx` – the control bar, the color bar, and the chart itself
- `src/app/examples/appstate/heatmapOrdinal2DChartStore.ts` – the example's state, including its data source
- `src/app/examples/dataproviders/waveData.ts` – the waves
- `src/app/examples/controls/ColorScaleControl.tsx` and `CellInterpolationControl.tsx` – the controls for the colors and the interpolation

The library (what you'd use in your own application):
- `<Chart>`, two `<OrdinalAxis>`es, `<HeatmapPlotOrdinal2D>`, `<Tracker>`, `<Tooltip>` with `<HeatmapOrdinal2DTooltipContent>`, and `<ColorBar>` or `<LiveColorBar>` with a `RangeStore`
- `Ordinal2DDataSource`, which holds the latest value of each cell, and `ordinal2DChartDataOf`, which creates the data it takes
