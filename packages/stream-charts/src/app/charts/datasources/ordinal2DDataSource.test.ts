import {Subject} from "rxjs";
import {ordinal2DChartDataOf, type Ordinal2DChartData} from "../observables/ordinals2d";
import {type OrdinalDatum, ordinalDatumOf} from "../series/ordinalSeries";
import {seriesFrom} from "../series/baseSeries";
import {Ordinal2DDataSource} from "./ordinal2DDataSource";

function sourceWith(initial: Array<OrdinalDatum>, onUpdateData?: (name: string, data: Array<OrdinalDatum>) => void) {
    const data = new Subject<Ordinal2DChartData>()
    const dataSource = new Ordinal2DDataSource({initialData: [seriesFrom('row', initial)], generator: () => data, onUpdateData})
    dataSource.start()
    const emit = (name: string, ...points: Array<OrdinalDatum>) => data.next(ordinal2DChartDataOf(new Map([[name, points]])))
    return {dataSource, emit, cells: () => Array.from(dataSource.series.get('row')!.data)}
}

describe('the data source for two category axes', () => {
    it('keeps only the latest value of each cell', () => {
        const {emit, cells} = sourceWith([ordinalDatumOf(0, 'a', 1), ordinalDatumOf(0, 'b', 2)])
        emit('row', ordinalDatumOf(10, 'b', 20))
        emit('row', ordinalDatumOf(20, 'b', 30), ordinalDatumOf(20, 'c', 40))
        expect(cells()).toEqual([ordinalDatumOf(0, 'a', 1), ordinalDatumOf(20, 'b', 30), ordinalDatumOf(20, 'c', 40)])
    })

    it('keeps only the last value of each cell in the initial data', () => {
        const {cells} = sourceWith([ordinalDatumOf(0, 'a', 1), ordinalDatumOf(5, 'a', 2)])
        expect(cells()).toEqual([ordinalDatumOf(5, 'a', 2)])
    })

    it('doesn\'t change the data it was given', () => {
        const initial = ordinalDatumOf(0, 'a', 1)
        const first = ordinalDatumOf(10, 'b', 2)
        const {emit} = sourceWith([initial])
        emit('row', first)
        emit('row', ordinalDatumOf(20, 'a', 3), ordinalDatumOf(20, 'b', 4))
        expect(initial).toEqual(ordinalDatumOf(0, 'a', 1))
        expect(first).toEqual(ordinalDatumOf(10, 'b', 2))
    })

    it('can clear a cell', () => {
        const {emit, cells} = sourceWith([ordinalDatumOf(0, 'a', 1)])
        emit('row', ordinalDatumOf(10, 'a', NaN))
        expect(cells()).toEqual([ordinalDatumOf(10, 'a', NaN)])
    })

    it('reports new data, and ignores series it doesn\'t have', () => {
        const updates: Array<string> = []
        const {dataSource, emit} = sourceWith([], name => updates.push(name))
        emit('row', ordinalDatumOf(10, 'a', 1))
        emit('other', ordinalDatumOf(20, 'a', 1))
        expect(updates).toEqual(['row', 'other'])
        expect(Array.from(dataSource.series.keys())).toEqual(['row'])
    })

    it('knows the latest time', () => {
        expect(sourceWith([]).dataSource.latestTime()).toBe(-Infinity)
        const {dataSource, emit} = sourceWith([ordinalDatumOf(5, 'a', 1)])
        expect(dataSource.latestTime()).toBe(5)
        emit('row', ordinalDatumOf(10, 'a', 1))
        expect(dataSource.latestTime()).toBe(10)
    })
})

describe('ordinal2DChartDataOf', () => {
    it('finds the series\' names and the latest time', () => {
        const newPoints = new Map([['r1', [ordinalDatumOf(1, 'a', 1), ordinalDatumOf(3, 'b', 1)]], ['r2', [ordinalDatumOf(2, 'a', 1)]]])
        expect(ordinal2DChartDataOf(newPoints)).toEqual({seriesNames: new Set(['r1', 'r2']), maxTime: 3, newPoints})
        expect(ordinal2DChartDataOf(new Map()).maxTime).toBe(-Infinity)
    })
})
