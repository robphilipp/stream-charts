import {type JSX, useCallback, useMemo, useRef, useState} from 'react';
import Checkbox from "../ui/Checkbox";
import {
    Grid,
    gridArea,
    GridItem,
    gridTemplateAreasBuilder,
    gridTrackTemplateBuilder,
    useGridCell,
    useGridCellHeight,
    useGridCellWidth,
    withFraction,
    withPixels
} from 'react-resizable-grid-layout';
import {lightTheme, type Theme} from "../ui/Themes.ts";

import {
    AxisLocation,
    Chart,
    ColorBar,
    defaultAxesFont,
    defaultMargin,
    formatNumber,
    HeatmapOrdinal2DTooltipContent,
    HeatmapPlotOrdinal2D,
    LiveColorBar,
    noop,
    OrdinalAxis,
    RangeStore,
    regexFilter,
    seriesFrom,
    Tooltip,
    Tracker,
    TrackerLabelLocation,
    type OrdinalSeries,
} from "stream-charts";
import {buttonStyle} from "../ui/utils";
import {ExpandableControlBar} from "../ui/ExpandableControlBar.tsx";
import {CommonExecutionControls} from "./controls/CommonExecutionControls.tsx";
import {CommonControls} from "./controls/CommonControls.tsx";
import {ColorScaleControl} from "./controls/ColorScaleControl.tsx";
import {COLOR_SCALES, DEFAULT_COLOR_LEVELS, defaultColorScaleFor} from "./options/colorScales.ts";
import {FilterIcon, HighlightAxesIcon, LagIcon, TooltipIcon, TrackerIcon} from "../ui/Icons.tsx";
import {SeriesFilter} from "./controls/SeriesFilter.tsx";
import {LagDisplay} from "./controls/LagDisplay.tsx";
import {Divider} from "../ui/Divider.tsx";
import {BufferingControl} from "./controls/BufferingControl.tsx";
import {DataUpdateRateControl} from "./controls/DataUpdateRateControl.tsx";
import {CellInterpolationControl} from "./controls/CellInterpolationControl.tsx";
import {NumberControl} from "./controls/NumberControl.tsx";
import {AGGREGATIONS} from "./options/aggregations.ts";
import {AggregationControl} from "./controls/AggregationControl.tsx";
import {DropDataControl} from "./controls/DropDataControl.tsx";
import {DROP_AFTER_10_SEC, dropDataOptionForMs} from "./options/dropDataAfter.ts";
import {ChartControlsHeader} from "./controls/ChartControlHeader.tsx";
import {ChartControls} from "./controls/ChartControls.tsx";
import {MissingDataControl} from "./controls/MissingDataControl.tsx";
import {TimeBinControl} from "./controls/TimeBinControl.tsx";
import {COLUMNS, ROWS} from "./dataproviders/waveData.ts";
import {useHeatmapOrdinal2DChartStore} from "./appstate/heatmapOrdinal2DChartStore.ts";

/**
 * The properties of the example of a heatmap with two category axes
 */
interface Props {
    // the theme (defaults to the light theme)
    theme?: Theme
    // the initial data (see routeData.ts)
    initialData: Array<OrdinalSeries>;
}

// calculates a unique chart ID when the module is loaded
const CHART_ID = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER)

// the values at the bottom and top of the colors when they don't follow the data
const FIXED_RANGE: [number, number] = [-1, 1]

// (small enough for the labels of 50 rows and 75 columns not to overlap)
const TICK_FONT = {...defaultAxesFont(), size: 9}
const X_TICK_STYLE = {rotation: 90, font: TICK_FONT}
const Y_TICK_STYLE = {font: TICK_FONT}

/**
 * Compiles the filter's regex string into a `RegExp`, falling back to a match-everything
 * regex when the string isn't a valid regular expression. See StreamingScatterChart's identical
 * helper for why this lives outside the component (a stable reference, not recompiled by a
 * selector on every render).
 * @param filterValue The string representation of the regex
 * @return The compiled regex, or a match-everything regex when the string is invalid
 */
const filterFrom = (filterValue: string): RegExp => regexFilter(filterValue).getOrElse(new RegExp(''))

/**
 * An example wrapper to a heatmap with two category axes: 50 rows by 75 columns of sensors, which
 * measure waves that move over them (see waveData.ts). Each cell is the mean of the sensor's latest readings. The chart's data comes from a data source held in the
 * app's store: Run/Pause start and stop the data source, which keeps ingesting even while this
 * chart is unmounted (e.g. on another page). The {@link Chart} updates itself with the new data
 * without causing React to re-render the component.
 * @param props The properties passed down from the parent
 * @return The streaming heatmap
 * @constructor
 */
export function StreamingHeatmapOrdinal2DChart(props: Props): JSX.Element {
    const {
        theme = lightTheme,
        initialData: originalInitialData = [],
    } = props

    // ----------------------------------------------------------------
    // GRAB STATE FROM STORE (zustand) -- see StreamingScatterChart for why the chart's settings
    // and data source live here rather than in local useState: this store survives a route
    // change (unmount/remount), so navigating away and back doesn't reset the chart's settings,
    // and the data source (which owns the stream's subscription and the series) keeps ingesting
    // while this chart is unmounted.
    //
    const dataSource = useHeatmapOrdinal2DChartStore(state => state.dataSource)
    const setInitialData = useHeatmapOrdinal2DChartStore(state => state.setInitialData)

    const running = useHeatmapOrdinal2DChartStore(state => state.running)
    const setRunning = useHeatmapOrdinal2DChartStore(state => state.setRunning)

    const filterValue = useHeatmapOrdinal2DChartStore(state => state.filterValue)
    const setFilterValue = useHeatmapOrdinal2DChartStore(state => state.setFilterValue)

    const visibility = useHeatmapOrdinal2DChartStore(state => state.visibility)
    const setVisibility = useHeatmapOrdinal2DChartStore(state => state.setVisibility)

    const dataUpdatePeriod = useHeatmapOrdinal2DChartStore(state => state.dataUpdatePeriod)
    const setDataUpdatePeriod = useHeatmapOrdinal2DChartStore(state => state.setDataUpdatePeriod)

    const windowingTime = useHeatmapOrdinal2DChartStore(state => state.windowingTime)
    const setWindowingTime = useHeatmapOrdinal2DChartStore(state => state.setWindowingTime)

    const zoomState = useHeatmapOrdinal2DChartStore(state => state.zoomState)
    const setZoomState = useHeatmapOrdinal2DChartStore(state => state.setZoomState)

    const reset = useHeatmapOrdinal2DChartStore(state => state.reset)
    //
    // ----------------------------------------------------------------

    const filter = useMemo(() => filterFrom(filterValue), [filterValue])

    // the series held by the data source (a new data source means new initial data)
    const initialData = useMemo(() => dataSource.seriesList(), [dataSource])

    // whether the store has already been seeded with the initial data from the props
    const seededInitialDataRef = useRef<boolean>(false)

    // (the colors follow the theme, until the user picks a color scale)
    const pickedColorScale = useHeatmapOrdinal2DChartStore(state => state.colorScale)
    const colorScale = pickedColorScale ?? defaultColorScaleFor(theme)
    const setColorScale = useHeatmapOrdinal2DChartStore(state => state.setColorScale)
    const interpolation = useHeatmapOrdinal2DChartStore(state => state.interpolation)
    const setInterpolation = useHeatmapOrdinal2DChartStore(state => state.setInterpolation)
    const colorLevels = useHeatmapOrdinal2DChartStore(state => state.colorLevels)
    const setColorLevels = useHeatmapOrdinal2DChartStore(state => state.setColorLevels)
    const colorInterpolator = COLOR_SCALES[colorScale][1]

    const autoScaleColors = useHeatmapOrdinal2DChartStore(state => state.autoScaleColors)
    const setAutoScaleColors = useHeatmapOrdinal2DChartStore(state => state.setAutoScaleColors)

    const dropAfterMs = useHeatmapOrdinal2DChartStore(state => state.dropAfterMs)
    const setDropAfterMs = useHeatmapOrdinal2DChartStore(state => state.setDropAfterMs)

    const timeBinSize = useHeatmapOrdinal2DChartStore(state => state.timeBinSize)
    const setTimeBinSize = useHeatmapOrdinal2DChartStore(state => state.setTimeBinSize)
    const missingData = useHeatmapOrdinal2DChartStore(state => state.missingData)
    const setMissingData = useHeatmapOrdinal2DChartStore(state => state.setMissingData)
    const aggregation = useHeatmapOrdinal2DChartStore(state => state.aggregation)
    const setAggregation = useHeatmapOrdinal2DChartStore(state => state.setAggregation)
    const {likeThePoints, format: valueFormat} = AGGREGATIONS[aggregation]
    // (there's no fixed range that would suit, for example, any count)
    const followData = autoScaleColors || !likeThePoints

    // the plot reports the range its colors span to this store, and the live color bar follows it, so
    // that only the color bar (and not this whole component) renders when the range changes
    const rangeStore = useMemo(() => new RangeStore(), [])

    // elapsed time
    const startTimeRef = useRef<number>(new Date().valueOf())
    const intervalRef = useRef<ReturnType<typeof setTimeout>>(undefined)
    const [elapsed, setElapsed] = useState<number>(0)

    // the time of the latest data shown
    const [chartTime, setChartTime] = useState<number>(0)

    // holds the latest `resetZoom` handed back by <HeatmapPlotOrdinal2D> (see its `onZoomReset` prop), so
    // that clearing the chart can also clear d3-zoom's own accumulated scale/pan state -- see
    // StreamingScatterChart's identical usage for the full explanation
    const resetZoomRef = useRef<() => void>(noop)
    const handleZoomReset = useCallback((resetZoom: () => void): void => {
        resetZoomRef.current = resetZoom
    }, [])

    // (a copy, because the data source changes its series)
    function initialDataFrom(data: Array<OrdinalSeries>): Array<OrdinalSeries> {
        return data.map(series => seriesFrom(series.name, series.data.slice()))
    }

    /**
     * Called when the user changes the regular expression filter
     * @param updatedFilter The updated the filter
     */
    function handleUpdateFilterValue(updatedFilter: string): void {
        // the component compiles the regex from the filter value (see `filterFrom`)
        setFilterValue(updatedFilter)
    }

    function handleWindowingTimeChange(ms: number): void {
        setWindowingTime(ms)
    }

    function handleDataUpdatePeriodChange(ms: number): void {
        setDataUpdatePeriod(ms)
    }

    // seeds the store with the initial data handed in through the props (the store survives
    // remounts, so this only needs to happen when the store hasn't been seeded yet). The ref
    // guard keeps this from looping when the supplied initial data is itself empty.
    // eslint-disable-next-line react-hooks/refs
    if (!seededInitialDataRef.current && (initialData.length === 0)) {
        seededInitialDataRef.current = true
        setInitialData(initialDataFrom(originalInitialData))
    }

    function handleRunPauseClick(): void {
        if (!running) {
            startTimeRef.current = new Date().valueOf()
            setElapsed(0)
            intervalRef.current = setInterval(() => setElapsed(new Date().valueOf() - startTimeRef.current), 1000)
        } else {
            if (intervalRef.current) clearInterval(intervalRef.current)
            intervalRef.current = undefined
        }
        setRunning(!running)
    }

    function handleClearClick(): void {
        // set the state back to the initial state of the store, and then re-seed the
        // initial data because the reset clears it (the filter is reset along with it)
        reset()
        setInitialData(initialDataFrom(originalInitialData))

        // reset local state to its original state
        setElapsed(0)
        setChartTime(0)

        // the store reset above clears the saved zoom, but the live plot keeps its own -- clear
        // that too
        resetZoomRef.current()
    }

    return (
        <Grid
            dimensionsSupplier={useGridCell}
            gridTemplateColumns={gridTrackTemplateBuilder()
                .addTrack(withFraction(1))
                .build()}
            gridTemplateRows={gridTrackTemplateBuilder()
                .addTrack(withPixels(50))
                .addTrack(withPixels(20))
                .addTrack(withFraction(1))
                .build()}
            gridTemplateAreas={gridTemplateAreasBuilder()
                .addArea("chart-controls", gridArea(1, 1))
                .addArea("chart-color-bar", gridArea(2, 1))
                .addArea("chart", gridArea(3, 1))
                .build()}
            styles={{color: '#d2933f'}}
        >
            <GridItem gridAreaName="chart-controls">
                <div style={{
                    display: 'flex',
                    flexDirection: 'row',
                    gap: 8,
                    alignItems: 'flex-start',
                    width: '100%',
                    minWidth: 0,
                    overflowX: 'auto',
                    overflowY: 'visible',
                    scrollbarWidth: 'thin',
                    padding: '12px 28px 20px 28px',
                    marginTop: '-12px',
                    boxSizing: 'border-box',
                }}>
                    <ExpandableControlBar
                        expandButtonStyle={buttonStyle(theme)}
                        backgroundColor={theme.backgroundColor}
                        borderColor={theme.disabledBackgroundColor}
                        borderRadius={10}
                        minHeight={46}
                        autoExpandOnMouseEnter={false}
                    >
                        <CommonExecutionControls
                            theme={theme}
                            type="header"
                            isRunning={running}
                            onRunPauseClick={handleRunPauseClick}
                            onClearClick={handleClearClick}
                        >
                            <LagIcon
                                color={elapsed - chartTime > 0 ? theme.color : theme.disabledBackgroundColor}
                                fill={elapsed - chartTime > 0 ? "#c64646" : "none"}
                            />
                            <FilterIcon color={filterValue.length > 0 ? theme.color : theme.disabledBackgroundColor}/>
                            <TooltipIcon color={visibility.tooltip ? theme.color : theme.disabledBackgroundColor}/>
                            <TrackerIcon color={visibility.tracker ? theme.color : theme.disabledBackgroundColor}/>
                            <HighlightAxesIcon color={visibility.highlightAxes ? theme.color : theme.disabledBackgroundColor}/>
                        </CommonExecutionControls>
                        <CommonControls>
                            <DropDataControl
                                theme={theme}
                                value={dropDataOptionForMs(dropAfterMs).getOrElse(DROP_AFTER_10_SEC)}
                                handleDropAfterChange={setDropAfterMs}
                                disabled={running}
                            />
                            <DataUpdateRateControl
                                theme={theme}
                                dataUpdatePeriod={dataUpdatePeriod}
                                handleDataUpdatePeriodChange={handleDataUpdatePeriodChange}
                                disabled={running}
                            />
                            <BufferingControl
                                theme={theme}
                                windowingTime={windowingTime}
                                handleWindowingTimeChange={handleWindowingTimeChange}
                                disabled={running}
                            />
                            <LagDisplay
                                theme={theme}
                                lag={elapsed - chartTime}
                            />
                            <Divider theme={theme}/>
                            <SeriesFilter
                                theme={theme}
                                filterValue={filterValue}
                                handleFilterUpdate={handleUpdateFilterValue}
                            />
                            <Checkbox
                                key={1}
                                checked={visibility.tooltip && !running}
                                disabled={running}
                                label="tooltip"
                                backgroundColor={theme.backgroundColor}
                                borderColor={theme.color}
                                labelColor={theme.color}
                                onChange={() => setVisibility({...visibility, tooltip: !visibility.tooltip})}
                            />
                            <Checkbox
                                key={2}
                                checked={visibility.tracker && !running}
                                disabled={running}
                                label="tracker"
                                backgroundColor={theme.backgroundColor}
                                borderColor={theme.color}
                                labelColor={theme.color}
                                onChange={() => setVisibility({...visibility, tracker: !visibility.tracker})}
                            />
                            <Checkbox
                                key={9}
                                checked={visibility.highlightAxes}
                                label="highlight axes"
                                backgroundColor={theme.backgroundColor}
                                borderColor={theme.color}
                                labelColor={theme.color}
                                onChange={() => setVisibility({...visibility, highlightAxes: !visibility.highlightAxes})}
                            />
                        </CommonControls>
                    </ExpandableControlBar>
                    <ExpandableControlBar
                        expandButtonStyle={buttonStyle(theme)}
                        backgroundColor={theme.backgroundColor}
                        borderColor={theme.disabledBackgroundColor}
                        borderRadius={10}
                        minHeight={46}
                        autoExpandOnMouseEnter={false}
                    >
                        <ChartControlsHeader type="header" theme={theme}>
                            <div style={{paddingRight: 10}}>Heatmap Controls</div>
                        </ChartControlsHeader>
                        <ChartControls type="controls">
                            <TimeBinControl theme={theme} timeBinSize={timeBinSize} setTimeBinSize={setTimeBinSize}/>
                            <AggregationControl theme={theme} aggregation={aggregation} setAggregation={setAggregation}/>
                            <MissingDataControl theme={theme} missingData={missingData} setMissingData={setMissingData}/>
                            <CellInterpolationControl theme={theme} interpolation={interpolation} setInterpolation={setInterpolation}/>
                            <NumberControl theme={theme} label="Color Levels" value={colorLevels} onChange={setColorLevels} min={2} integer={true}/>
                            <ColorScaleControl
                                theme={theme}
                                colorScale={colorScale}
                                setColorScale={setColorScale}
                                autoScale={autoScaleColors}
                                setAutoScale={setAutoScaleColors}
                            />
                        </ChartControls>
                    </ExpandableControlBar>
                </div>
            </GridItem>
            <GridItem gridAreaName="chart-color-bar">
                <div style={{display: 'flex', justifyContent: 'flex-end', paddingRight: 35, boxSizing: 'border-box'}}>
                    {followData ?
                        <LiveColorBar
                            colorInterpolator={colorInterpolator}
                            store={rangeStore}
                            format={valueFormat}
                            fixedWidthFont={true}
                            emptyLabel="no data"
                            colorLevels={colorLevels < DEFAULT_COLOR_LEVELS ? colorLevels : undefined}
                            color={theme.color as string}
                        /> :
                        <ColorBar
                            colorInterpolator={colorInterpolator}
                            range={FIXED_RANGE}
                            format={valueFormat}
                            fixedWidthFont={true}
                            emptyLabel="no data"
                            colorLevels={colorLevels < DEFAULT_COLOR_LEVELS ? colorLevels : undefined}
                            color={theme.color as string}
                        />
                    }
                </div>
            </GridItem>
            <GridItem gridAreaName="chart">
                <Chart
                    chartId={CHART_ID}
                    width={useGridCellWidth()}
                    height={useGridCellHeight()}
                    margin={{...defaultMargin, top: 15, right: 35, left: 90, bottom: 75}}
                    color={theme.color}
                    backgroundColor={theme.backgroundColor}
                    dataSource={dataSource}
                    seriesFilter={filter}
                    onUpdateChartTime={setChartTime}
                    windowingTime={windowingTime}
                    dataUpdatePeriod={dataUpdatePeriod}
                >
                    <OrdinalAxis
                        axisId="x-axis-1"
                        location={AxisLocation.Bottom}
                        categories={COLUMNS}
                        label="columns"
                        axisTickStyle={X_TICK_STYLE}
                    />
                    <OrdinalAxis
                        axisId="y-axis-1"
                        location={AxisLocation.Left}
                        categories={ROWS}
                        label="rows"
                        axisTickStyle={Y_TICK_STYLE}
                    />
                    <Tracker
                        visible={visibility.tracker}
                        labelLocation={TrackerLabelLocation.ByAxis}
                        style={{color: theme.color}}
                        font={{color: theme.color}}
                    />
                    <Tracker
                        visible={visibility.tracker}
                        trackerAxis={AxisLocation.Left}
                        labelLocation={TrackerLabelLocation.ByAxis}
                        style={{color: theme.color}}
                        font={{color: theme.color}}
                    />
                    <Tooltip
                        visible={visibility.tooltip}
                        style={{
                            fontColor: theme.color,
                            backgroundColor: theme.backgroundColor,
                            borderColor: theme.color,
                            backgroundOpacity: 0.9,
                        }}
                    >
                        <HeatmapOrdinal2DTooltipContent valueFormatter={value => formatNumber(value, valueFormat.replace(/^\d+/, ""))}/>
                    </Tooltip>
                    <HeatmapPlotOrdinal2D
                        interpolation={interpolation}
                        colorLevels={colorLevels}
                        colorInterpolator={colorInterpolator}
                        timeBinSize={timeBinSize}
                        aggregation={aggregation}
                        missingData={missingData}
                        valueDomain={followData ? undefined : FIXED_RANGE}
                        onValueRangeChange={rangeStore.report}
                        panEnabled={true}
                        zoomEnabled={true}
                        zoomKeyModifiersRequired={true}
                        highlightAxesOnMouseOver={visibility.highlightAxes}
                        zoomState={zoomState}
                        onZoomStateChange={setZoomState}
                        onZoomReset={handleZoomReset}
                    />
                </Chart>
            </GridItem>
        </Grid>
    );
}
