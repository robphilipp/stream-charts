import {initialRateData} from "../dataproviders/waveRateData";
import {useHeatmapChartStore} from "./heatmapChartStore";

const store = () => useHeatmapChartStore.getState()
const latestTime = (): number => store().dataSource.latestTime()
// (a neuron is read every 10 ms, at a moment of its own)
const expectLatest = (time: number): void => {
    expect(latestTime()).toBeGreaterThan(time - 10)
    expect(latestTime()).toBeLessThanOrEqual(time)
}

describe('the heatmap example\'s state', () => {
    beforeEach(() => {
        jest.useFakeTimers()
        store().reset()
        store().setInitialData(initialRateData(Array.from({length: 10}, (_, i) => `HC ${i + 1}`), 100))
    })
    afterEach(() => {
        store().setRunning(false)
        jest.useRealTimers()
    })

    it('runs and pauses its data source', () => {
        expectLatest(100)
        store().setRunning(true)
        expect(store().running).toBe(true)
        jest.advanceTimersByTime(200)
        store().setRunning(false)
        expectLatest(300)
        const paused = latestTime()
        jest.advanceTimersByTime(200)
        expect(latestTime()).toBe(paused)
    })

    it('generates data at the chosen update rate', () => {
        store().setDataUpdatePeriod(100)
        store().setRunning(true)
        jest.advanceTimersByTime(99)
        expectLatest(100)
        jest.advanceTimersByTime(1)
        expectLatest(200)
    })

    it('goes back to the initial settings, stopped, and without data, when reset', () => {
        store().setColorScale('viridis')
        store().setAutoScaleColors(true)
        store().setMissingData('interpolate')
        store().setAggregation('max')
        store().setTimeBinSize(500)
        store().setNumberOfSeries(100)
        store().setVisibility({...store().visibility, tooltip: true})
        store().setRunning(true)
        store().reset()

        expect(store()).toMatchObject({
            colorScale: undefined, autoScaleColors: false, numberOfSeries: 32, dataUpdatePeriod: 25, timeBinSize: 25, aggregation: 'mean', missingData: 'hatch', running: false, visibility: {tooltip: false}
        })
        expect(store().dataSource.seriesList()).toEqual([])
    })
})
