import {initialRateData} from "../dataproviders/randomRateData";
import {useHeatmapChartStore} from "./heatmapChartStore";

const store = () => useHeatmapChartStore.getState()
const latestTime = (): number => store().dataSource.latestTime()

describe('the heatmap example\'s state', () => {
    beforeEach(() => {
        jest.useFakeTimers()
        store().reset()
        store().setInitialData(initialRateData(['HC 1', 'HC 2'], 50, 2))
    })
    afterEach(() => {
        store().setRunning(false)
        jest.useRealTimers()
    })

    it('runs and pauses its data source', () => {
        expect(latestTime()).toBe(100)
        store().setRunning(true)
        expect(store().running).toBe(true)
        jest.advanceTimersByTime(200)
        store().setRunning(false)
        expect(latestTime()).toBe(300)
        jest.advanceTimersByTime(200)
        expect(latestTime()).toBe(300)
    })

    it('generates data at the chosen update rate', () => {
        store().setDataUpdatePeriod(100)
        store().setRunning(true)
        jest.advanceTimersByTime(200)
        expect(Array.from(store().dataSource.series.get('HC 1')!.data).map(datum => datum.x)).toEqual([50, 100, 200, 300])
    })

    it('goes back to the initial settings, stopped, and without data, when reset', () => {
        store().setColorScale('viridis')
        store().setAutoScaleColors(true)
        store().setNumberOfSeries(100)
        store().setVisibility({...store().visibility, tooltip: true})
        store().setRunning(true)
        store().reset()

        expect(store()).toMatchObject({
            colorScale: 'magma', autoScaleColors: false, numberOfSeries: 32, running: false, visibility: {tooltip: false}
        })
        expect(store().dataSource.seriesList()).toEqual([])
    })
})
