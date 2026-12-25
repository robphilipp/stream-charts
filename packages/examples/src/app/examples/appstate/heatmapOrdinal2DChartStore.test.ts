import {initialWaveData} from "../dataproviders/waveData";
import {useHeatmapOrdinal2DChartStore} from "./heatmapOrdinal2DChartStore";

const store = () => useHeatmapOrdinal2DChartStore.getState()
// (the times of the source and of its readings; a sensor is read every 20 ms, at a moment of its own)
const latestTime = (): number => store().dataSource.latestTime()
const readings = () => store().dataSource.seriesList().flatMap(({data}) => Array.from(data).map(({time}) => time))

describe('the state of the heatmap example with two category axes', () => {
    beforeEach(() => {
        jest.useFakeTimers()
        store().reset()
        store().setInitialData(initialWaveData(['row 1', 'row 2'], ['col 1', 'col 2'], 25))
    })
    afterEach(() => {
        store().setRunning(false)
        jest.useRealTimers()
    })

    it('runs, pauses, and carries on from where it paused', () => {
        store().setRunning(true)
        expect(store().running).toBe(true)
        jest.advanceTimersByTime(200)
        store().setRunning(false)
        const paused = latestTime()
        expect(paused).toBeGreaterThan(160)
        expect(paused).toBeLessThanOrEqual(200)
        jest.advanceTimersByTime(500)
        expect(latestTime()).toBe(paused)
        store().setRunning(true)
        jest.advanceTimersByTime(100)
        expect(latestTime()).toBeGreaterThan(paused + 60)
        expect(latestTime()).toBeLessThanOrEqual(paused + 100)
    })

    it('generates data at the chosen update rate', () => {
        const start = latestTime()
        store().setDataUpdatePeriod(100)
        store().setRunning(true)
        jest.advanceTimersByTime(99)
        expect(latestTime()).toBe(start)
        jest.advanceTimersByTime(1)
        expect(latestTime()).toBeGreaterThan(start + 60)
    })

    it('keeps the readings for the drop-after time, or for as long as the time bin', () => {
        store().setDropAfterMs(100)
        store().setTimeBinSize(200)
        store().setRunning(true)
        jest.advanceTimersByTime(500)
        expect(readings().length).toBeGreaterThan(30)
        readings().forEach(time => expect(time).toBeGreaterThanOrEqual(latestTime() - 200))
        store().setDropAfterMs(300)
        jest.advanceTimersByTime(500)
        expect(Math.min(...readings())).toBeLessThan(latestTime() - 200)
        readings().forEach(time => expect(time).toBeGreaterThanOrEqual(latestTime() - 300))
    })

    it('goes back to the initial settings, stopped, and without data, when reset', () => {
        store().setColorScale('viridis')
        store().setAutoScaleColors(true)
        store().setMissingData('interpolate')
        store().setAggregation('max')
        store().setTimeBinSize(500)
        store().setDropAfterMs(20_000)
        store().setInterpolation('smooth')
        store().setColorLevels(8)
        store().setZoomState({k: 2, ranges: {x: [-0.5, 1.5]}})
        store().setVisibility({...store().visibility, tooltip: true})
        store().setRunning(true)
        store().reset()

        expect(store()).toMatchObject({
            colorScale: undefined, timeBinSize: 50, dropAfterMs: 10_000, aggregation: 'mean', missingData: 'hatch', interpolation: 'none', colorLevels: 64, autoScaleColors: false, zoomState: undefined, dataUpdatePeriod: 25, running: false, visibility: {tooltip: false}
        })
        expect(store().dataSource.seriesList()).toEqual([])
    })
})
