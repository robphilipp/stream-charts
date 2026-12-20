import {type JSX, useEffect, useMemo, useState} from 'react'
import {interval, type Observable} from "rxjs"
import {map} from "rxjs/operators"
import {interpolateMagma} from "d3"
import {
    AxisLocation,
    Chart,
    ColorBar,
    ContinuousAxis,
    HeatmapPlot,
    HeatmapTooltipContent,
    LiveColorBar,
    OrdinalAxis,
    RangeStore,
    seriesFrom,
    TimeSeriesDataSource,
    type TimeSeriesChartData,
    Tooltip,
} from "stream-charts"
import type {Theme} from "../ui/Themes.ts"
import {buttonStyle} from "../ui/utils"

/**
 * The properties
 */
interface Props {
    theme: Theme
    /** The number of rows (cells) */
    rows?: number
    /** Each value's time bin (ms) */
    binMs?: number
    /** The time window shown (ms) */
    timeWindow?: number
    plotWidth?: number
    plotHeight?: number
}

const CHART_ID = 7

const hz = (value: number): string => `${value.toLocaleString(undefined, {maximumFractionDigits: 1})} Hz`
const ms = (value: number): string => `${value.toLocaleString(undefined, {maximumFractionDigits: 0})} ms`

/**
 * The rates of `rows` cells in one time bin ending at `time`: a bump of activity that travels around
 * the rows (a full turn every 4 s), on top of a noisy background rate
 * @param names The rows' names
 * @param time The end of the bin (ms)
 * @return The chart data for the bin
 */
function binOfRates(names: Array<string>, time: number): TimeSeriesChartData {
    const centre = (time / 4000 * names.length) % names.length
    return {
        seriesNames: new Set(names),
        maxTime: time,
        maxTimes: new Map(names.map(name => [name, time])),
        newPoints: new Map(names.map((name, row) => {
            // the distance around the ring of rows, from the bump's centre
            const distance = Math.min(Math.abs(row - centre), names.length - Math.abs(row - centre))
            const rate = 40 * Math.exp(-distance * distance / 4) + 3 * Math.random()
            return [name, [{x: time, y: rate}]]
        }))
    }
}

/**
 * A streaming heatmap: a row per cell, a cell per time bin coloured by the rate. Toggle the scale
 * between a fixed range and one that follows the data (the color bar follows it too); pause to
 * hover a cell and see its row's rates over the window.
 * @param props The properties
 * @return The example
 */
export function StreamingHeatmapChart(props: Props): JSX.Element {
    const {theme, rows = 32, binMs = 50, timeWindow = 5000, plotWidth = 900, plotHeight = 420} = props

    const names = useMemo(() => Array.from({length: rows}, (_, i) => `cell ${i + 1}`), [rows])
    const dataSource = useMemo(
        () => new TimeSeriesDataSource({
            initialData: names.map(name => seriesFrom(name)),
            generator: (): Observable<TimeSeriesChartData> => interval(binMs).pipe(map(i => binOfRates(names, (i + 1) * binMs))),
            dropDataAfter: 2 * timeWindow,
        }),
        [names, binMs, timeWindow]
    )
    // (stopped, not disposed, on unmount: in development React runs each cleanup once before the real one)
    useEffect(() => (): void => dataSource.stop(), [dataSource])

    const [running, setRunning] = useState(false)
    const [fixedScale, setFixedScale] = useState(true)
    const valueDomain = useMemo<[number, number] | undefined>(() => fixedScale ? [0, 45] : undefined, [fixedScale])
    const rangeStore = useMemo(() => new RangeStore(), [])

    function toggleRunning(): void {
        if (running) dataSource.stop()
        else dataSource.start()
        setRunning(!running)
    }

    return (
        <div style={{color: theme.color, backgroundColor: theme.backgroundColor, padding: 10}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8}}>
                <button style={buttonStyle(theme)} onClick={toggleRunning}>{running ? 'Pause' : 'Run'}</button>
                <button style={buttonStyle(theme)} onClick={() => setFixedScale(!fixedScale)}>
                    {fixedScale ? 'Scale: 0–45 Hz' : 'Scale: follows the data'}
                </button>
                <span style={{flex: 1}}/>
                {valueDomain ?
                    <ColorBar colorInterpolator={interpolateMagma} range={valueDomain} label="Hz" color={theme.color}/> :
                    <LiveColorBar colorInterpolator={interpolateMagma} store={rangeStore} label="Hz" color={theme.color}/>
                }
            </div>
            <Chart
                chartId={CHART_ID}
                width={plotWidth}
                height={plotHeight}
                margin={{top: 10, left: 70, right: 20, bottom: 40}}
                color={theme.color}
                backgroundColor={theme.backgroundColor}
                dataSource={dataSource}
                windowingTime={binMs}
                dataUpdatePeriod={binMs}
            >
                <ContinuousAxis axisId="x-axis-1" location={AxisLocation.Bottom} domain={[0, timeWindow]} label="t (ms)"/>
                <OrdinalAxis axisId="y-axis-1" location={AxisLocation.Left} categories={names} label="" font={{size: 9}}/>
                <HeatmapPlot
                    colorInterpolator={interpolateMagma}
                    valueDomain={valueDomain}
                    onValueRangeChange={rangeStore.report}
                    withCadence={true}
                    zoomEnabled={true}
                    panEnabled={true}
                />
                <Tooltip
                    visible={true}
                    style={{
                        fontColor: theme.color,
                        backgroundColor: theme.backgroundColor,
                        borderColor: theme.color,
                        backgroundOpacity: 0.9,
                    }}
                >
                    <HeatmapTooltipContent xFormatter={ms} yFormatter={hz}/>
                </Tooltip>
            </Chart>
        </div>
    )
}
