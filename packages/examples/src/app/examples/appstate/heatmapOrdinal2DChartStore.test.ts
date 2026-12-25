import {initialWaveData} from "../dataproviders/waveData";
import {useHeatmapOrdinal2DChartStore} from "./heatmapOrdinal2DChartStore";

const store = () => useHeatmapOrdinal2DChartStore.getState()
const latestTime = (): number => store().dataSource.latestTime()

describe('the state of the heatmap example with two category axes', () => {
    beforeEach(() => {
        jest.useFakeTimers()
        store().reset()
        store().setInitialData(initialWaveData(['row 1', 'row 2'], ['col 1', 'col 2']))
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
        expect(latestTime()).toBe(200)
        store().setRunning(true)
        jest.advanceTimersByTime(100)
        expect(latestTime()).toBe(300)
    })

    it('generates data at the chosen update rate', () => {
        store().setDataUpdatePeriod(100)
        store().setRunning(true)
        jest.advanceTimersByTime(99)
        expect(latestTime()).toBe(0)
        jest.advanceTimersByTime(1)
        expect(latestTime()).toBe(100)
    })

    it('goes back to the initial settings, stopped, and without data, when reset', () => {
        store().setColorScale('viridis')
        store().setAutoScaleColors(true)
        store().setInterpolation('smooth')
        store().setColorLevels(8)
        store().setZoomState({k: 2, ranges: {x: [-0.5, 1.5]}})
        store().setVisibility({...store().visibility, tooltip: true})
        store().setRunning(true)
        store().reset()

        expect(store()).toMatchObject({
            colorScale: undefined, interpolation: 'none', colorLevels: 64, autoScaleColors: false, zoomState: undefined, dataUpdatePeriod: 25, running: false, visibility: {tooltip: false}
        })
        expect(store().dataSource.seriesList()).toEqual([])
    })
})
