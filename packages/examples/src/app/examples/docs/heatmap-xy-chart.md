### the XY heatmap chart

The 2D heatmap on the previous page already has a value for each of its cells. But often your data isn't on a grid at all: it's a stream of points, at any x and any y. This heatmap makes the grid for you. You give it the points and the size of the cells, and tell it how to turn the points in a cell into one value: count them, average them, take their variance, and so on. Both of its axes are numeric.

Use it for anything that's measured (or just happens) at places on a surface: where people click on a page, where an animal goes in a box, the readings of sensors that move around, or the density of a cloud of points.

#### what you're looking at

<figure>
    <img src="./images/heatmap-xy-chart.png" alt="The XY heatmap example: a surface of 15 by 10 meters, divided into small square cells, whose colors form curved bands of high and low values, with a color bar above the chart">
    <figcaption>
        <b>Figure 12</b> The XY heatmap, with its color bar. Each cell's color is the mean of the measurements made there in the last 750 ms.
    </figcaption>
</figure>

Ten sensors measure the height of the waves from the previous page, now on a surface of 15 by 10 meters. Every measurement is at a random place, and it's a little off. Together, the sensors make some thirty thousand of them a second. The plot puts them into cells of 0.25 by 0.25 meters, and shows the mean of each cell, over the latest 750 ms. A cell that nobody measured in that time has no value, so it's hatched with gray lines instead (the "no data" in the color bar's key).

The sensors have a preference for high places, so they measure more often on the crests than in the troughs. You won't see that in the mean, but you will when you set the **Aggregation** to "Count". And "Variance" picks out the places where the waves are changing the fastest, because the measurements there, made over 750 ms, differ the most.

#### getting a closer look

- **Zoom** by holding shift (or ctrl) and scrolling. Both axes zoom by the same amount, around the place under the mouse. The cells keep their size in meters, so they get bigger on the screen.
- **Pan** by dragging, in any direction. You can't drag past the ends of the axes.
- **Hover** over a cell, with the chart paused and the **tooltip** on, to see the cell's place, its value, and the number of points in it, along with the mean and highest value of the cells in its row and in its column, and a sparkline of the row's values.
- **Turn on the tracker**, and you get a crosshair, labelled with the x and the y.

The zoom is still there when you switch to another tab and come back. **Reset** clears it.

#### controls just for this chart

<figure>
    <img src="./images/heatmap-xy-controls.png" alt="The XY heatmap's two control bars, the second one expanded, with its controls outlined" width="460px">
    <figcaption>
        <b>Figure 13</b> The XY heatmap's two control bars. The second one, opened with its expand button, has the controls for the cells and their colors. The first one has the common controls (see the common controls page).
    </figcaption>
</figure>

- **x Bin Size** and **y Bin Size** (in meters) – The size of the cells. They work while the chart is running, too. Large cells hold more points, so their values are less noisy, but they show less detail. *Wired to:* the plot's `xBinSize` and `yBinSize` properties.
- **Time Bin (ms)** – Which points count: those of the latest 750 ms, to start with. The bin moves along as new points arrive. Shorter, and the waves are sharper, but there are fewer points in each cell. Longer, and the waves smear out as they move. *Wired to:* the plot's `timeBinSize` property.
- **Aggregation** – How the points in a cell are turned into its value. *Wired to:* the plot's `aggregation` property.
- **Missing Data** – What to do about the cells without data: "Hatched" marks them with gray lines, and "Interpolated" fills them in from the cells around them (see the heatmap's page). It's handy for small cells and short time bins, which leave many cells without a point. *Wired to:* the plot's `missingData` property.
- **Interpolation** – Whether to fill in the values between the cells' centers, for a smooth surface rather than rectangles. See below. *Wired to:* the plot's `interpolation` property.
- **Color Levels** – The number of different colors. *Wired to:* the plot's `colorLevels` property (and the color bar's).
- **Colors** and **colors follow the data** – As for the other heatmaps. The fixed range (-1 to 1) only makes sense for an aggregation whose values are heights, so for the count, the sum, the variance, and the standard deviation, the colors always follow the data.

The **drop-after** control sets how long the chart holds the points. Only those of the time bin count, but the longer it holds them, the further you can stretch the time bin while the chart is paused. (The example holds them for at least the length of the time bin.)

There's no **Cadence**, because there's no time axis to move.

The **RegEx filter** matches the names of the *sensors*. Try `sensor [1-3]$`: the cells are then calculated from the points of the first three sensors only, and more of them have no data.

#### smoothing it out

Set the **Interpolation** to "Smooth" and the **Color Levels** to 10, and the heatmap turns into something like a contour plot:

<figure>
    <img src="./images/heatmap-xy-contours.png" alt="The XY heatmap with smooth interpolation and ten color levels: the waves are smooth, nested bands of color, and the color bar has ten steps">
    <figcaption>
        <b>Figure 14</b> The same waves, with the smooth interpolation and ten color levels. Each band of color is a range of heights, and the edge between two bands is a contour line.
    </figcaption>
</figure>

There are three kinds of `interpolation`:
- `'none'` – Each cell is a rectangle of one color.
- `'linear'` – The value runs in a straight line from the center of one cell to the center of the next, so at its center, each cell has exactly its own value. It shows all of the data's noise.
- `'smooth'` – The value follows a curve without kinks, which also evens out some of the difference between neighboring cells. That makes it the better one for noisy data, and for contours, but the highest peaks come out a little lower.

It only changes how the cells are drawn. The tooltip still shows the cell under the mouse, with its own value. A cell without data isn't filled in from its neighbors: it stays hatched, unless you set the **Missing Data** to "Interpolated". And when the cells are smaller than a pixel, there's nothing to fill in, so they're drawn as they are.

For smoother contours, use larger cells, or a longer time bin.

#### the aggregations

All three heatmaps have the same ones:

| `aggregation` | the cell's value |
|---|---|
| `'count'` | the number of points in the cell |
| `'sum'`, `'mean'`, `'median'`, `'min'`, `'max'` | that of the points' values |
| `'variance'`, `'stdDev'` | the sample variance or standard deviation of the points' values. It takes two points, so a cell with only one has no value. |
| `'latest'` | the value of the latest point |
| a function | whatever it returns |

A function gets the cell's points (at least one), each with its `x`, `y`, `time`, and `value`, and returns the cell's value. For example, this colors each cell by the spread between its highest and lowest values:

```ts
import {max, min} from "d3";
import type {Continuous2DDatum} from "stream-charts";

const spreadOf = (points: ReadonlyArray<Continuous2DDatum>): number =>
    max(points, point => point.value)! - min(points, point => point.value)!

// ... and then, in the chart
// <HeatmapPlotContinuous2D xBinSize={0.5} yBinSize={0.5} timeBinSize={1000} aggregation={spreadOf}/>
```

Define the function outside your component (or wrap it in `useCallback`). The plot recalculates the whole grid when it's handed a new function.

#### things to know when you use your own data

- **A point is a `Continuous2DDatum`**: `{x, y, time, value}`. Create one with `continuous2DDatumOf(x, y, time, value)`. The `value` is optional. Leave it out when a point is just something that happened at a place, and it's 1, so that the sum of the points is their count.
- **Series share the cells.** The points of all the series that the filter lets through go into the same grid. So split your points into series if you'd like to filter them (by sensor, for example), and otherwise use a single one.
- **The data source keeps the points, not the cells.** So set its `dropDataAfter` to the time bin, or longer. If it's shorter, the plot misses points, and without it, the source keeps every point.
- **The cells' edges are at the multiples of the bin size**, wherever the axis starts. With a bin size of 0.25, there's a cell from 0 to 0.25, and one from 0.25 to 0.5. A point on an edge is in the cell above it (or to its right).
- **Missing isn't low.** Cells without a value are hatched, rather than left blank, because a blank cell looks just like one with a low value when the color scale starts at the color of the background. The plot's `emptyCellColor` sets the color of the lines (`'transparent'` turns them off), and the color bar's `emptyLabel` adds the key.
- **Every new batch of points recalculates the grid.** The example, with some twenty thousand points in the time bin, runs at a full 60 frames per second. With a great many points or tiny cells, buffer the data for longer. The median and your own functions take the most work, because they need all of a cell's points at once. Filling in missing cells takes time, too, so with more than 100,000 cells in view, they stay hatched.

#### where the code lives

The example (yours to copy, change, or ignore):
- `src/app/examples/StreamingHeatmapContinuous2DChart.tsx` – the control bar, the color bar, and the chart itself
- `src/app/examples/appstate/heatmapContinuous2DChartStore.ts` – the example's state, including its data source
- `src/app/examples/dataproviders/wavePointData.ts` – the sensors and their measurements
- `src/app/examples/controls/TimeBinControl.tsx`, `AggregationControl.tsx`, `CellInterpolationControl.tsx`, and `NumberControl.tsx` – the controls for the cells

The library (what you'd use in your own application):
- `<Chart>`, two `<ContinuousAxis>`es, `<HeatmapPlotContinuous2D>`, `<Tracker>`, `<Tooltip>` with `<HeatmapContinuous2DTooltipContent>`, and `<ColorBar>` or `<LiveColorBar>` with a `RangeStore`
- `Continuous2DDataSource`, which holds the points, and `continuous2DChartDataOf`, which creates the data it takes
