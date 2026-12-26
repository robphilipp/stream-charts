import {seriesFrom, type Datum} from "stream-charts";
import {initialOutlierData} from "../dataproviders/randomOutlierData";
import {REAL_TIME_SPEED} from "../options/speeds";
import {useHeatmapChartStore} from "./heatmapChartStore";
import {baseDataFnFactory, MEASURES, NOISE_SIGMA, SERIES_NAME, useOutlierChartStore} from "./outlierChartStore";
import {useRasterChartStore} from "./rasterChartStore";
import {useScatterChartStore} from "./scatterChartStore";

// (many series, so that there's a spike at about every update of the raster example)
const series = () => Array.from({length: 200}, (_, i) => seriesFrom<Datum>(`HC ${i}`, [{x: 100, y: 500}]))

const EXAMPLES = [
    {name: 'scatter', store: useScatterChartStore, seed: () => useScatterChartStore.getState().setInitialData(series())},
    {name: 'raster', store: useRasterChartStore, seed: () => useRasterChartStore.getState().setInitialData(series())},
    {name: 'heatmap', store: useHeatmapChartStore, seed: () => useHeatmapChartStore.getState().setInitialData(series())},
    {
        name: 'outlier', store: useOutlierChartStore, seed: () => useOutlierChartStore.getState().setInitialData(
            initialOutlierData(SERIES_NAME, baseDataFnFactory(), MEASURES, NOISE_SIGMA, 25, 4)
        )
    },
]

describe.each(EXAMPLES)("the $name example's clock", ({store, seed}) => {
    beforeEach(() => {
        jest.useFakeTimers()
        seed()
    })
    afterEach(() => {
        store.getState().setRunning(false)
        store.getState().setSpeed(REAL_TIME_SPEED)
        jest.useRealTimers()
    })

    it("sets the speed of the data's time, also while running", () => {
        const latest = (): number => store.getState().dataSource.latestTime()
        store.getState().setSpeed('1/8')
        store.getState().setRunning(true)
        jest.advanceTimersByTime(4000)
        expect(latest()).toBeGreaterThan(560)
        expect(latest()).toBeLessThanOrEqual(600.001)

        store.getState().setSpeed('2')
        jest.advanceTimersByTime(1000)
        expect(latest()).toBeGreaterThan(2400)
        expect(latest()).toBeLessThanOrEqual(2600.001)
    })
})
