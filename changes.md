# change history

## version 2.4.0 (error bars, and auto-scaling y-axes that tightens)

**Fixed**
1. With the `NoCurveFactory` as their `interpolation`, the `<ScatterPlot>` and `<OutlierPlot>` drew straight lines between the points, rather than no line. They now draw none, and the scatter plot's tooltip only shows when the mouse is over a point. The "No Line" interpolation of the examples works again, and the scatter example shows its markers with it.

**New**
1. Added the `<ContinuousAxis>`'s `autoScaleTighten` and `autoScaleTightenDelay`, for auto-scaling y-axes that also tighten again once the data on screen no longer needs the room (e.g. when a spike has scrolled off screen), and not only grow. An axis eases back after it has had room to spare for the delay (2 seconds by default), and never gets tighter than its `domain`. It's off by default, so existing charts don't change.
2. The scatter, bar, and outlier examples have a "tighten" checkbox, next to the one for auto-scaling.
3. The `<ScatterPlot>` can show the errors of its points, as vertical bars (`errorDisplay="bars"`) or as a shaded area around the line (`errorDisplay="area"`), in the series' color. A `Datum` has an optional `error`: a distance (`2` for ±2), a distance for each direction (`{minus: 1, plus: 3}`), or the bounds themselves (`{lower: 9, upper: 13}`). `datumOf` and `timeSeriesFromTuples` take it, too. Use `errorOpacity` for the area's opacity, and `errorCapWidth` for the bars' caps. Auto-scaling y-axes make room for the errors that are shown, and the scatter plot's tooltip shows them next to the values. They're off by default, so existing charts don't change.
4. The scatter example has an "Errors" control, for bars, an area, or neither.

## version 2.3.1 (README on npm)

**Fixed**
1. The library's page on npm had no README, although the package held one. It now has a shorter version of the README (npm limits its length), with links to the full one on GitHub. (Not sure what changed to cause the need for this.)

## version 2.3.0 (stream clocks for cadence)

**New**
1. Added the `<Chart>`'s `clock`, for streams that run slower or faster than real time, such as a simulation that takes 8 seconds to simulate 1. With cadence (`withCadence`), the time axes move by this clock between the data's arrivals. It's a function that returns the stream's time (a `StreamClock`), or a `scaledClock(rate)`, whose speed can be changed while the chart runs (`setRate`). When the stream turns out to be slower than its clock says, the axes slow down until the data has caught up, rather than running ahead of it. Without a `clock`, nothing changes.
2. The scatter, raster, heatmap and outlier examples have a "Clock Speed" control, for the speed of their simulations.
3. The README explains how to chart streams that don't run in real time, and its header image has a second row, with the three heatmaps.

## version 2.2.0 (heatmap plots)

**Fixed**
1. On a continuous y-axis, the value that the `<Tracker>` hands to `onTrackerUpdate` was the one at a point below the mouse, by the height of the chart's bottom margin, so it differed from the value in the tracker's label. They're now the same.
2. The `TimeSeriesDataSource` only dropped old points (`dropDataAfter`) from a series when that series had new ones, so a series that went quiet kept its old points for good. It now drops them from every series whose clock moves on (see `timeGroupFor`), which can leave a quiet series empty.
3. A point whose time isn't a finite number (e.g. `NaN`) kept the `TimeSeriesDataSource` from dropping the points behind it, and could stop the time axis from scrolling. Such points are now left out.

**New**
1. Added the `<HeatmapPlot>`: many series over time, a row per series and a cell per time bin (`TimeSeriesDataSource`, an `<OrdinalAxis>` of the series names). It puts the points into bins of the `timeBinSize`, and colors each cell by the `aggregation` of its points: `count`, `sum`, `mean`, `median`, `min`, `max`, `variance`, `stdDev`, `latest`, or a function of the points. The colors span a fixed `valueDomain`, or run from 0 to a percentile of the visible values (`autoScalePercentile`, default 0.99) that moves up at once and eases down. It reports the range they span (`onValueRangeChange`), draws the visible cells in one batch per color (`colorLevels`), and takes the time plots' cadence, zoom, pan and hover settings.
2. Added `<HeatmapTooltipContent>`: the hovered cell's row, time bin, value and number of points, and the row's mean, highest value, and a sparkline of its values.
3. Added `<ColorBar>`, a color key for a range, and `<LiveColorBar>` with `RangeStore`, a key that follows the heatmap's automatic range without redrawing the chart. Their numbers' `format` (a d3 format specifier) and `fixedWidthFont` keep the bar from moving as the numbers change.
4. Added the `<HeatmapPlotOrdinal2D>`: a heatmap with categories on both axes, whose cells are colored by the `aggregation` of the points for their x- and y-category in the latest `timeBinSize`. It zooms and pans on both axes, can keep its zoom across remounts (`zoomState`, `onZoomStateChange`), and takes the `<HeatmapPlot>`'s color settings. Its automatic color range follows negative values, too.
5. Added the `Ordinal2DDataSource`, which holds the points (`OrdinalDatum`: `{time, ordinal, value}`) for as long as its `dropDataAfter`, its chart data (`Ordinal2DChartData`, created with `ordinal2DChartDataOf`), and `<HeatmapOrdinal2DTooltipContent>`: the hovered cell's row, column, value and number of points, the mean and highest value of its row and its column, and a sparkline of the row's values.
6. Added the `<HeatmapPlotContinuous2D>`: a heatmap of points on a surface, with numeric axes. It puts the points into cells of `xBinSize` by `yBinSize`, and colors each cell by the `aggregation` of its points in the latest `timeBinSize`. Otherwise, it works as the `<HeatmapPlotOrdinal2D>` does.
7. Added the `Continuous2DDataSource`, which holds the points (`Continuous2DDatum`: `{x, y, time, value}`) for as long as its `dropDataAfter`, its chart data (`Continuous2DChartData`, created with `continuous2DChartDataOf`), and `<HeatmapContinuous2DTooltipContent>`: the hovered cell's place, value and number of points, the mean and highest value of its row and its column, and a sparkline of the row's values.
8. The heatmaps mark the cells without data (no points, or a value that isn't finite) with faint diagonal lines (`emptyCellColor`), so that missing data doesn't look like a low value. With `missingData="interpolate"`, they fill in the ones between cells with data instead, from the nearest cells in their row and column, and the tooltips say so. The color bars' `emptyLabel` adds a key for them, and their `colorLevels` shows the colors in steps.
9. The `interpolation` (`linear` or `smooth`) of the `<HeatmapPlotOrdinal2D>` and `<HeatmapPlotContinuous2D>` fills in the values between the cells' centers, for a smooth surface. Together with a small number of `colorLevels`, it gives bands, like a filled contour plot.
10. The `<Tracker>` works on category axes: its label is the category under the mouse, and `onTrackerUpdate` reports the category's index.
11. The example app has a tab for each heatmap, with a page for each in its guide.

## version 2.1.3 (raster tile placement)

**Fixed**
1. In 2.1.1 and 2.1.2, after the raster plot rebuilt its tiles (on a zoom, pan, reset, or resize), its spikes could sit a fraction of a pixel (up to half a device pixel) from where they were drawn before, so their edges were shaded differently. The tiles' grid was anchored where the time window started when the tiles were built, so the rounding of a tile's position to whole device pixels depended on when it was built. The grid is now anchored at a fixed time, so for the same view, a rebuilt tile is drawn and placed exactly like the one it replaces.

## version 2.1.2 (raster overlap shading)

**Fixed**
1. In 2.1.1, after the raster plot rebuilt its tiles (on a zoom, pan, reset, or resize), overlapping spikes of a translucent color came out lighter than when they were first drawn: a rebuilt tile filled all of a color's spikes as one shape, which paints the overlaps only once, whereas spikes drawn as they arrived were painted over one another, darkening the overlaps. So the same data could look different depending on how it had been drawn. Each spike is now filled on its own, as in 2.1.0, so the overlaps look the same however a tile was drawn.

## version 2.1.1 (incremental raster drawing)

**Fixed**
1. The raster plot slowed as the spikes in its time window grew: every frame redrew every spike in the window, one line at a time. At a few thousand spikes a second over a 20 s window, frames took 25–50 ms, and the plot scrolled at 20–30 fps. It now draws incrementally. Its spikes are kept in offscreen time tiles, each frame draws only the spikes that arrived since the last frame, and then places the visible tiles. A frame's cost no longer grows with the number of spikes in the window. In one test, with 300 rows at up to 6.8k spikes a second, the longest frame went from 47 ms to under 2 ms, and the plot scrolled at a steady 60 fps. The tiles are rebuilt only when the time scale (zoom, resize), the rows, their styles, the series filter, or the data change. Panning and scrolling reuse them. Spikes are drawn as filled rectangles, one batch per color. The hovered series is drawn over the tiles, in its highlight style.
2. Finding the raster spike under the mouse (for the tooltip) no longer rebuilds the hit-testing geometry of every spike on every frame. It looks only at the spikes near the mouse.

**New**
1. The raster plot takes `incremental` (`boolean`, default `true`). Set it to `false` to redraw all the visible spikes every frame. A raster plot on a non-linear time axis (e.g. a log axis) always redraws every frame.

## version 2.1.0 (geo plot, smooth cadence scrolling)

**Fixed**
1. With cadence, the time axes of the scatter, raster, and outlier plots scrolled unevenly: they moved on each cadence tick (e.g. every 25 ms), which rarely lines up with the display's frames, so on a 60 Hz display they moved on two frames out of three. They now move on every frame of the display.

**New**
1. The scatter, raster, outlier, and Poincaré plots take `withCadence` (`boolean`) to turn cadence on.
2. Added the `<GeoPlot>`, which plots events from sensors at places on the earth (`GeoDatum`: a sensor ID, latitude, longitude, time, and payload, held by a `GeoDataSource`) on a globe or a map:
   - **Projections and views.** Any d3-geo projection, by name (`GeoProjections`, from `orthographic` to `albersUsa`) or as a projection. Dragging turns the earth, or, in the `shift` view mode (always, for a composite projection like Albers USA), slides the map; the wheel zooms about the mouse (`panEnabled`, `zoomEnabled`). The view can frame a shape (`fitTo`, `fitPadding`) or a `center` (`{latitude, longitude}`), zoom in as far as `maxZoom`, turn by itself (`autoRotate`), be kept across remounts (`viewState`, `onViewChange`), and report the part of the earth it shows as it settles (`onViewBoxChange`), e.g. to load map data for it.
   - **The map.** An application-supplied `basemap` and `borders`, and `layers` – each with its own fill (a color, or a feature's, for a choropleth), outline, opacity, zooms, labels, and points drawn as dots (e.g. cities) – each at levels of detail by zoom (`GeoMapData`), in `mapColors`. Only what might show in the view is drawn, and the map's data can be drawn without resampling (`resample={false}`), which keeps zooming in on a detailed map smooth.
   - **Events.** Each event's marker, sized and colored by the event (`radiusOf`, `colorOf`), fading as it ages (`fade`), and flashing as it arrives (`flash`: a ring that grows and fades, with flashes of your own for each event, merged when close together).
   - **Aggregates.** A `GeoDataSource` keeps roll-ups of its events by place (`byLocation`, `bySensor`, `byGridCell`), broken down by group, with measures (`countOf`, `sumOf`, `meanOf`, `minOf`, `maxOf`, `latestOf`, and your own with `reduceOf` and `measureOf`), each with its units and format (`formatMeasure`), kept up to date as events arrive and are dropped (and, for the series a filter takes, when asked: `aggregates(name, seriesFilter)`); it keeps each sensor's events, too (`sensorEventsOf`). The plot shows each event (`mode="events"`), a roll-up's aggregates (`mode="aggregates"`), or, by the zoom, clusters that come apart into the events as the view zooms in (`mode="auto"`, reporting what it shows through `onAutoRollupChange`; its clusters, like its events, follow the chart's series filter). The aggregates are drawn as circles, grid cells, or pies – a wedge per group – sized and colored by their measures, with keys (`aggregates`).
   - **Hovering.** `<GeoPlotTooltipContent>` shows an event's or an aggregate's details – shown while the data source runs, too – with sparklines of the sensors' readings (`sparklineValueOf`). Hovering a series, in the legend or on the map, shows its events alone or highlights them (`hoveredSeries`).

**Deprecated**
1. `withCadenceOf` (a period, in ms): any value still turns cadence on, but the period is no longer used. Use `withCadence`.

**Changed**
1. The library's peer dependencies on React (`react`, `react-dom`) are now `^19.2.0`: the plots use `useEffectEvent`, which React has had since 19.2.

## version 2.0.0 (data sources, canvas rendering, outlier plot)

A redesign of how charts get their data and how they're drawn. Code written for 1.x needs updating; see "migrating from 1.x" in the [README](README.md).

**Breaking changes**
1. Charts read their data from an application-owned *data source* (`TimeSeriesDataSource`, `IteratesDataSource`, `OrdinalDataSource`, `OutlierDataSource`), handed to the chart through its new `dataSource` property. The data source subscribes to a *generator* (a function that creates the RxJS observable) when started, and unsubscribes when stopped. The `<Chart>`'s `initialData`, `seriesObservable`, `shouldSubscribe`, `onSubscribe`, and `onUpdateData` properties are gone: the initial data and `onUpdateData` are now data-source options, and running is controlled with `dataSource.start()` and `dataSource.stop()`.
2. `dropDataAfter` moved from the plots to the data sources (and can be changed with `setDropDataAfter`).
3. Charts are drawn on a single `<canvas>` rather than SVG elements. The `svgStyle` property still styles the chart's container.
4. `Datum` is now `{x, y}` rather than `{time, value}` (create one with `datumOf(time, value)`), and `seriesFromTuples` is now `timeSeriesFromTuples`. Series data is held in a `FastShiftArray`, so dropping old data is cheap.
5. `TrackerLabelLocation.WithMouse` was removed (`ByAxis` is the default, and `Nowhere` hides the labels).
6. `zoomKeyModifiersRequired` now defaults to `true` (hold shift or ctrl while scrolling to zoom).
7. The `useDataObservable` and `useInitialData` hooks were replaced by `useDataSource` and `useDataSourceRunning`.
8. The public API is everything exported from the package root (`import {...} from "stream-charts"`); anything else is internal. Several 1.x exports were renamed or removed.

**New**
1. Data keeps streaming while a chart is unmounted (for example, when the user navigates to another page), and a restarted data source carries on from its latest data rather than starting over.
2. Added the `<OutlierPlot>`, which plots a series with a confidence band for each measure (for example 1σ, 2σ, 3σ), and marks the points outside a band. Includes the `<OutlierPlotTooltipContent>`, which accepts custom content through `useOutlierTooltip`.
3. Added the `<EmptyAxis>`, a plain line for a side of the plot that has no axis.
4. Continuous y-axes can auto-scale (grow to fit the data on screen) in the scatter, bar, and outlier plots (`autoScale`, `autoScaleMin`, `autoScaleMax`, `autoScalePadding`, `autoScaledDomain`, `onAutoScale`).
5. The scatter plot can draw markers at each point (`markerRadius`, `hideMarkersWhileRunning`).
6. The Poincaré plot can colorize its lines by age (`colorizeLines`, `lineStartColor`, `lineEndColor`, `lineColorSteps`).
7. All plots can highlight the axes of the hovered series (`highlightAxesOnMouseOver`), and hand back a `resetZoom` function (`onZoomReset`) for resetting the zoom along with the axes.
8. The bar and Poincaré plots' zoom can survive remounting (`zoomState`, `onZoomStateChange`).
9. The chart takes a `dataUpdatePeriod`, which gives smoother scrolling when the data arrives at a known, regular period.
10. Custom tooltip content can be built on the new `<TooltipContent>` component. The raster, bar, and Poincaré tooltips now include sparklines.
11. Series filters are screened for regular expressions that risk catastrophic backtracking (`regexFilter`, `literalFilter`, `isSafeRegex`).
12. A plot on the wrong kind of axis (for example, a bar plot whose x-axis is a `<ContinuousAxis>`) reports which plot, which axis, and which axis component it needs, rather than naming the old axis types. The Poincaré plot now checks its axes too. See "which axes each plot takes" in the [README](README.md).
13. The bar plot zooms in the same direction as the other plots for the same wheel or trackpad gesture (it used to zoom the opposite way).
14. `<ScatterPlotTooltipContent>` and `<RasterPlotTooltipContent>` take an `intervalFormatter` for the mean interval between points (or spikes), a duration, which used to be formatted by the `xValueFormatter` (or `xFormatter`), and still is, by default.
15. A bottom x-axis' label is drawn above the chart's bottom edge, so that its descenders (as in `(ms)` or `f[n](x)`) are no longer cut off.

**Packaging and documentation**
1. Dependencies are now declared correctly (in 1.x they were all listed only as development dependencies, so none were installed with the package). React 19, RxJS 7, and d3 7 are peer dependencies, so the library shares the application's copies (`npm install stream-charts react react-dom rxjs d3`). The small utilities the library uses internally (`result-fn`, `fast-shift-array`, `safe-regex`), and d3's type definitions, are installed with the package.
2. Built with TypeScript 6 and tested with Jest 30.
3. Rewrote the README for the new API, with a quick start, a migration guide, and links to the example project's guides and tutorials. The API docs now cover the public API only.

## version 1.2.1 (doc update)

Added videos of the charts to the documentation.

## version 1.2.0 (legend)

Added a legend that can be external to the chart or internal (under the SVG element). When mousing over a legend item, the corresponding series is highlighted. And when mousing over a series, the corresponding legend item is highlighted. 

## version 1.1.2 (continuous x-axes labels not updating on theme change)

Fixed an issue where the labels on the continuous x-axes were not updating when the theme changed.

## version 1.1.1 (code-sandbox example)

Added link to code-sandbox example.

## version 1.1.0 (bar chart, Poincare chart, refactoring)
1. Added bar chart
2. Added Poincare chart
3. Refactored code for better readability and maintainability
4. Added tests
5. Fixed an incorrect calculation of the plot size from the svg container size

## version 1.0.1 (tooltip clipping issue)
Fixed issue where the tooltip was getting clipped at the top of the plot under certain circumstances.

## version 1.0.0 (composability, multi-axes, performance, spline, axes scales, cadence)
1. A chart's configuration in no longer passed as properties of the component, but rather a `<Chart>` is composed by adding components such as axes, tracker, tooltip, and a plot.
2. Charts can now have two x-axes and two y-axes.
3. Continuous numeric axes can have linear, power, or log scales.
4. Scatter charts allow setting/updating the spline (interpolation).
5. Cleaner updates and performance.
6. Now allows setting cadence for plots with sporadic updates so that the time updates smoothly.
7. Cleaner approach to resetting a chart. 

[Examples](https://github.com/robphilipp/stream-charts-examples) are updated with new version.

## version 0.2.1 (raster chart height fix)
The SVG container height was incorrectly calculated for the raster chart.

## version 0.2.0 (responsive, unique svg node ids)
1. When the `width` property for the `ScatterChart` and for the `RasterChart` are not specified, and the `width` is specified as a percentage in the new `svgStyle` properties object, then the width of the chart will remain that percentage of the parent's width when the user resizes the window.
2. Updated the SVG node ids so that they remain unique to each instance of a chart type.


## version 0.1.0 (pure lib)
Updated project to be a pure library and moved [examples](https://github.com/robphilipp/stream-charts-examples), that uses this library, to a separate project.

## version 0.0.16 (control timing of subscription)
Previously, the charts subscribed to the rxjs observable upon mounting, and started consuming data. The default behaviour after this update is the same. However, now, using the `shouldSubscribe` property, you can control when the chart subscribes to the data.

## version 0.0.15 (replaced indexes with maps)
Switched the `ChartData` interface to use a map of series names to new series data, rather than relying on indexes. Now a map with the series name and an array of `Datum` is all that's needed to update the chart. This removes the tedious bookkeeping required when using indexes. 

## version 0.0.14 (reduced size)
Failed attempts

## version 0.0.13 (reduced size)
Moved typescript to devDeps, moved react stuff to peerDeps.

## version 0.0.12 (reduced size)
Apparently github actions ignores the .npmignore file.

## version 0.0.11 (reduced size)
Added .npmignore to exclude images in docs and move deps to devDeps.

## version 0.0.10 (removed unused deps)
1. Removed unused dependencies

## version 0.0.9 (user docs, cleaning, refactoring)
1. Added user docs (more to come)
2. Refactored a few things to clean up the code
3. Cleaned up a few unused props

## version 0.0.8 (suppressed warning)
Suppressed react-hook warning about exhaustive deps and added comment describe why this is needed and ok.

## version 0.0.7 (updates for npm)
1. Added repo information to the package.json for publishing to npm
2. Removed the `private` field from package.json

## version 0.0.6 (fixed tests, cleaned up radial magnifier)
1. Fixed all the test conditions to use `expect` properly :)
2. Cleaned up the limiting condition for the radial magnifier.

## version 0.0.5 (raster magnifier ticks and labels; test)
1. Added ticks and labels for the time-axis of the bar-magnifier available in the raster chart.
2. Added a number of tests.

## version 0.0.4 (bug fixes)
1. Fixed raster chart controls so that when the magnifier is selected, and then the tooltip, the tooltip actually shows.
2. Cleaned up the raster-chart example

## version 0.0.3 (bug fixes)
1. Cleaned up a bunch of small bugs related to the selection of enhancements (tooltip, tracker, magnifier).
2. Updated the test application style.

## version 0.0.2 (basic functionality)
1. Added radial magnifier to the scatter chart; has axes in the lens
2. Added time to the tracker for the scatter and raster charts
3. Added regex filtering of series in the plot to reduce clutter
4. Exposed the rxjs observable and update callbacks
5. Updated the examples

## version 0.0.1 (initial release)