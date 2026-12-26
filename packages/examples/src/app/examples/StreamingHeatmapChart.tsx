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
    type AxisInterval,
    AxisLocation,
    Chart,
    ColorBar,
    ContinuousAxis,
    defaultMargin,
    EmptyAxis,
    formatNumber,
    HeatmapPlot,
    HeatmapTooltipContent,
    LiveColorBar,
    noop,
    OrdinalAxis,
    RangeStore,
    regexFilter,
    seriesFrom,
    Tooltip,
    Tracker,
    TrackerLabelLocation,
    type AggregationName,
    type TimeSeries,
} from "stream-charts";
import {buttonStyle} from "../ui/utils";
import {ExpandableControlBar} from "../ui/ExpandableControlBar.tsx";
import {CommonExecutionControls} from "./controls/CommonExecutionControls.tsx";
import {CommonControls} from "./controls/CommonControls.tsx";
import {ColorScaleControl} from "./controls/ColorScaleControl.tsx";
import {COLOR_SCALES, defaultColorScaleFor} from "./options/colorScales.ts";
import {DROP_AFTER_20_SEC, dropDataOptionForMs} from "./options/dropDataAfter.ts";
import {FilterIcon, HighlightAxesIcon, LagIcon, TooltipIcon, TrackerIcon} from "../ui/Icons.tsx";
import {SeriesFilter} from "./controls/SeriesFilter.tsx";
import {DropDataControl} from "./controls/DropDataControl.tsx";
import {SpeedControl} from "./controls/SpeedControl.tsx";
import {LagDisplay} from "./controls/LagDisplay.tsx";
import {Divider} from "../ui/Divider.tsx";
import {CadenceControl} from "./controls/CadenceControl.tsx";
import {BufferingControl} from "./controls/BufferingControl.tsx";
import {AGGREGATIONS} from "./options/aggregations.ts";
import {AggregationControl} from "./controls/AggregationControl.tsx";
import {ChartControlsHeader} from "./controls/ChartControlHeader.tsx";
import {ChartControls} from "./controls/ChartControls.tsx";
import {MissingDataControl} from "./controls/MissingDataControl.tsx";
import {TimeBinControl} from "./controls/TimeBinControl.tsx";
import {DataUpdateRateControl} from "./controls/DataUpdateRateControl.tsx";
import {NumberOfSeriesControl} from "./controls/NumberOfSeriesControl.tsx";
import {initialRateData, TOP_RATE} from "./dataproviders/waveRateData.ts";
import {useHeatmapChartStore} from "./appstate/heatmapChartStore.ts";

/**
 * The properties of the heatmap example
 */
interface Props {
    // the theme (defaults to the light theme)
    theme?: Theme
    // the initial data (the default number of series, see routeData.ts)
    initialData: Array<TimeSeries>;
}

// calculates a unique chart ID when the module is loaded
const CHART_ID = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER)

const X_AXIS_ID = 'x-axis-1'

// the values at the bottom and top of the colors when they don't follow the data (Hz)
const FIXED_RANGE: [number, number] = [0, TOP_RATE]

// the format of the color bar's numbers: one decimal, and room for up to 999.9. They're padded to the same
// width, so that the bar holds still while they change
const COLOR_BAR_FORMAT = "5.1f"

// the aggregations whose values are rates, too
const RATE_AGGREGATIONS = new Set<AggregationName>(['mean', 'median', 'min', 'max', 'stdDev', 'latest'])

// the length of the initial data (ms)
const INITIAL_DATA_MS = 2000

const formatMs = (time: number): string => `${formatNumber(time, " ,.0f")} ms`

/**
 * Generates the initial (static) data for the specified number of series, named "HC 1" through
 * "HC {numberOfSeries}", matching the naming used for the chart's default initial data.
 * @param numberOfSeries The number of series for which to generate initial data
 * @return The generated initial data
 */
function initialDataForSeriesCount(numberOfSeries: number): Array<TimeSeries> {
    return initialRateData(
        Array.from({length: numberOfSeries}, (_, index) => `HC ${index + 1}`),
        INITIAL_DATA_MS
    )
}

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
 * An example wrapper to a heatmap: a row for each neuron, and a cell for each time bin, colored by the
 * mean of the readings of the neuron's firing rate in it, as waves of activity pass (see waveRateData.ts). The
 * chart's data comes from a data source held in the app's store: Run/Pause start and stop the data source, which keeps ingesting even while this
 * chart is unmounted (e.g. on another page). The {@link Chart} updates itself with the new data
 * without causing React to re-render the component.
 * @param props The properties passed down from the parent
 * @return The streaming heatmap
 * @constructor
 */
export function StreamingHeatmapChart(props: Props): JSX.Element {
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
    const dataSource = useHeatmapChartStore(state => state.dataSource)
    const setInitialData = useHeatmapChartStore(state => state.setInitialData)

    const running = useHeatmapChartStore(state => state.running)
    const setRunning = useHeatmapChartStore(state => state.setRunning)

    const xAxisRange = useHeatmapChartStore(state => state.xAxisRange)
    const setXAxisRange = useHeatmapChartStore(state => state.setXAxisRange)

    const filterValue = useHeatmapChartStore(state => state.filterValue)
    const setFilterValue = useHeatmapChartStore(state => state.setFilterValue)

    const visibility = useHeatmapChartStore(state => state.visibility)
    const setVisibility = useHeatmapChartStore(state => state.setVisibility)

    const dropAfterMs = useHeatmapChartStore(state => state.dropAfterMs)
    const setDropAfterMs = useHeatmapChartStore(state => state.setDropAfterMs)

    const numberOfSeries = useHeatmapChartStore(state => state.numberOfSeries)
    const setNumberOfSeries = useHeatmapChartStore(state => state.setNumberOfSeries)

    const dataUpdatePeriod = useHeatmapChartStore(state => state.dataUpdatePeriod)
    const setDataUpdatePeriod = useHeatmapChartStore(state => state.setDataUpdatePeriod)

    const windowingTime = useHeatmapChartStore(state => state.windowingTime)
    const setWindowingTime = useHeatmapChartStore(state => state.setWindowingTime)

    const cadence = useHeatmapChartStore(state => state.cadence)
    const setCadence = useHeatmapChartStore(state => state.setCadence)
    const speed = useHeatmapChartStore(state => state.speed)
    const setSpeed = useHeatmapChartStore(state => state.setSpeed)
    const clock = useHeatmapChartStore(state => state.clock)

    const reset = useHeatmapChartStore(state => state.reset)
    //
    // ----------------------------------------------------------------

    const filter = useMemo(() => filterFrom(filterValue), [filterValue])

    // the series held by the data source (a new data source means new initial data)
    const initialData = useMemo(() => dataSource.seriesList(), [dataSource])

    // whether the store has already been seeded with the initial data from the props
    const seededInitialDataRef = useRef<boolean>(false)

    // (the colors follow the theme, until the user picks a color scale)
    const pickedColorScale = useHeatmapChartStore(state => state.colorScale)
    const colorScale = pickedColorScale ?? defaultColorScaleFor(theme)
    const setColorScale = useHeatmapChartStore(state => state.setColorScale)
    const colorInterpolator = COLOR_SCALES[colorScale][1]

    const autoScaleColors = useHeatmapChartStore(state => state.autoScaleColors)
    const setAutoScaleColors = useHeatmapChartStore(state => state.setAutoScaleColors)

    const timeBinSize = useHeatmapChartStore(state => state.timeBinSize)
    const setTimeBinSize = useHeatmapChartStore(state => state.setTimeBinSize)
    const missingData = useHeatmapChartStore(state => state.missingData)
    const setMissingData = useHeatmapChartStore(state => state.setMissingData)
    const aggregation = useHeatmapChartStore(state => state.aggregation)
    const setAggregation = useHeatmapChartStore(state => state.setAggregation)
    const {likeThePoints} = AGGREGATIONS[aggregation]
    // (there's no fixed range that would suit, for example, any count)
    const followData = autoScaleColors || !likeThePoints
    // (a count has no unit, and a variance has another one)
    const unit = RATE_AGGREGATIONS.has(aggregation) ? 'Hz' : undefined
    const formatCell = (value: number): string => `${formatNumber(value, " ,.1f")}${unit === undefined ? '' : ` ${unit}`}`

    // the plot reports the range its colors span to this store, and the live color bar follows it, so
    // that only the color bar (and not this whole component) renders when the range changes
    const rangeStore = useMemo(() => new RangeStore(), [])

    // elapsed time
    const startTimeRef = useRef<number>(0)
    const intervalRef = useRef<ReturnType<typeof setTimeout>>(undefined)
    const [elapsed, setElapsed] = useState<number>(0)

    // holds the latest `resetZoom` handed back by <HeatmapPlot> (see its `onZoomReset` prop), so
    // that clearing the chart can also clear d3-zoom's own accumulated scale/pan state -- see
    // StreamingScatterChart's identical usage for the full explanation
    const resetZoomRef = useRef<() => void>(noop)
    const handleZoomReset = useCallback((resetZoom: () => void): void => {
        resetZoomRef.current = resetZoom
    }, [])

    function initialDataFrom(data: Array<TimeSeries>): Array<TimeSeries> {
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

    /**
     * Updates the time from the chart (the max value of the axes ranges)
     * @param times A map associating the axis with its time range
     */
    function handleChartTimeUpdate(times: Map<string, AxisInterval>): void {
        // IMPORTANT: only call the store setter when the value has actually changed -- see
        // StreamingScatterChart's identical guard for the full explanation
        const xAxisInterval = times.get(X_AXIS_ID)
        if (xAxisInterval) {
            const [start, end] = xAxisInterval.asTuple()
            if (start !== xAxisRange[0] || end !== xAxisRange[1]) {
                setXAxisRange([start, end])
            }
        }
    }

    /**
     * Called when the user changes the number of series. Regenerates the initial data so
     * it has the specified number of series (only available while the chart isn't running).
     * @param count The number of series
     */
    function handleNumberOfSeriesChange(count: number): void {
        setNumberOfSeries(count)
        setInitialData(initialDataForSeriesCount(count))
    }

    function handleWindowingTimeChange(ms: number): void {
        setWindowingTime(ms)
    }

    function handleCadenceChange(enabled: boolean): void {
        setCadence(enabled)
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
            // (the elapsed time is by the simulation's clock)
            startTimeRef.current = clock(performance.now())
            setElapsed(0)
            intervalRef.current = setInterval(() => setElapsed(clock(performance.now()) - startTimeRef.current), 1000)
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

        // the store reset above already restores the axis' own domain, but d3-zoom keeps its
        // own accumulated scale/pan state on the canvas element itself -- clear that too, or the
        // next zoom gesture would compute its new scale against the stale, pre-reset transform
        resetZoomRef.current()
    }

    // the chart time is the end of the x-axis range
    const chartTime = xAxisRange[1]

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
                                value={dropDataOptionForMs(dropAfterMs).getOrElse(DROP_AFTER_20_SEC)}
                                handleDropAfterChange={setDropAfterMs}
                                disabled={running}
                            />
                            <NumberOfSeriesControl
                                theme={theme}
                                numberOfSeries={numberOfSeries}
                                handleNumberOfSeriesChange={handleNumberOfSeriesChange}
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
                            <CadenceControl
                                theme={theme}
                                cadence={cadence}
                                handleCadenceChange={handleCadenceChange}
                                disabled={running}
                            />
                            <SpeedControl
                                theme={theme}
                                speed={speed}
                                handleSpeedChange={setSpeed}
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
                            label={unit}
                            format={COLOR_BAR_FORMAT}
                            fixedWidthFont={true}
                            emptyLabel="no data"
                            color={theme.color as string}
                        /> :
                        <ColorBar
                            colorInterpolator={colorInterpolator}
                            range={FIXED_RANGE}
                            label={unit}
                            format={COLOR_BAR_FORMAT}
                            fixedWidthFont={true}
                            emptyLabel="no data"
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
                    margin={{...defaultMargin, top: 15, right: 35, left: 90, bottom: 50}}
                    color={theme.color}
                    backgroundColor={theme.backgroundColor}
                    dataSource={dataSource}
                    seriesFilter={filter}
                    onUpdateAxesBounds={handleChartTimeUpdate}
                    windowingTime={windowingTime}
                    dataUpdatePeriod={dataUpdatePeriod}
                    clock={clock}
                >
                    <ContinuousAxis
                        axisId="x-axis-1"
                        location={AxisLocation.Bottom}
                        domain={[xAxisRange[0], xAxisRange[1]]}
                        label="t (ms)"
                    />
                     <EmptyAxis
                        axisId="x-axis-2"
                        location={AxisLocation.Top}
                    />
                    <OrdinalAxis
                        axisId="y-axis-1"
                        location={AxisLocation.Left}
                        categories={initialData.map(series => series.name)}
                        label="neurons"
                    />
                    <EmptyAxis
                        axisId="y-axis-2"
                        location={AxisLocation.Right}
                    />
                    <Tracker
                        visible={visibility.tracker}
                        labelLocation={TrackerLabelLocation.ByAxis}
                        labelFormatter={formatMs}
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
                        <HeatmapTooltipContent xFormatter={formatMs} yFormatter={formatCell}/>
                    </Tooltip>
                    <HeatmapPlot
                        colorInterpolator={colorInterpolator}
                        timeBinSize={timeBinSize}
                        aggregation={aggregation}
                        missingData={missingData}
                        valueDomain={followData ? undefined : FIXED_RANGE}
                        onValueRangeChange={rangeStore.report}
                        panEnabled={true}
                        zoomEnabled={true}
                        zoomKeyModifiersRequired={true}
                        withCadence={cadence}
                        highlightAxesOnMouseOver={visibility.highlightAxes}
                        onZoomReset={handleZoomReset}
                    />
                </Chart>
            </GridItem>
        </Grid>
    );
}
