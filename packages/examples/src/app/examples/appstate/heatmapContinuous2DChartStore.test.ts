import {initialPointData} from "../dataproviders/wavePointData";
import {useHeatmapContinuous2DChartStore} from "./heatmapContinuous2DChartStore";

const store = () => useHeatmapContinuous2DChartStore.getState()
const latestTime = (): number => store().dataSource.latestTime()
// (the points are at random times, so the latest is a little before the update)
const expectLatestTime = (time: number): void => {
    expect(latestTime()).toBeLessThanOrEqual(time)
    expect(latestTime()).toBeGreaterThan(time - 5)
}

describe('the state of the heatmap example with two numeric axes', () => {
    beforeEach(() => {
        jest.useFakeTimers()
        store().reset()
        store().setInitialData(initialPointData(['a', 'b']))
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
        jest.advanceTimersByTime(500)
        expectLatestTime(200)
        store().setRunning(true)
        jest.advanceTimersByTime(100)
        expectLatestTime(300)
    })

    it('generates data at the chosen update rate', () => {
        store().setDataUpdatePeriod(100)
        store().setRunning(true)
        jest.advanceTimersByTime(99)
        expectLatestTime(0)
        jest.advanceTimersByTime(1)
        expectLatestTime(100)
    })

    it('keeps the points for the drop-after time, or for as long as the time bin, also after a reset', () => {
        const oldest = (): number => Math.min(...store().dataSource.seriesList().map(({data}) => data[0].time))
        store().setDropAfterMs(100)
        store().setTimeBinSize(200)
        store().setRunning(true)
        jest.advanceTimersByTime(1000)
        expect(latestTime() - oldest()).toBeGreaterThan(150)
        expect(latestTime() - oldest()).toBeLessThanOrEqual(200)
        store().setTimeBinSize(50)
        jest.advanceTimersByTime(100)
        expect(latestTime() - oldest()).toBeLessThanOrEqual(100)

        store().reset()
        store().setInitialData(initialPointData(['a', 'b']))
        store().setRunning(true)
        jest.advanceTimersByTime(1000)
        expect(latestTime() - oldest()).toBeGreaterThan(400)
    })

    it('goes back to the initial settings, stopped, and without data, when reset', () => {
        store().setColorScale('viridis')
        store().setXBinSize(1)
        store().setYBinSize(2)
        store().setMissingData('interpolate')
        store().setAggregation('variance')
        store().setInterpolation('smooth')
        store().setColorLevels(8)
        store().setTimeBinSize(50)
        store().setDropAfterMs(20_000)
        store().setAutoScaleColors(true)
        store().setZoomState({k: 0.5, ranges: {x: [2, 9]}})
        store().setVisibility({...store().visibility, tooltip: true})
        store().setRunning(true)
        store().reset()

        expect(store()).toMatchObject({
            colorScale: undefined, xBinSize: 0.25, yBinSize: 0.25, aggregation: 'mean', missingData: 'hatch', interpolation: 'none', colorLevels: 64, timeBinSize: 750, dropAfterMs: 10_000, autoScaleColors: false, zoomState: undefined, dataUpdatePeriod: 25, running: false, visibility: {tooltip: false}
        })
        expect(store().dataSource.seriesList()).toEqual([])
    })
})
