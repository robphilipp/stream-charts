import {from, map, Subject} from "rxjs";
import {ordinal2DChartDataOf, type Ordinal2DChartData} from "../observables/ordinals2d";
import {type OrdinalDatum, ordinalDatumOf} from "../series/ordinalSeries";
import {seriesFrom} from "../series/baseSeries";
import {Ordinal2DDataSource} from "./ordinal2DDataSource";

function sourceWith(
    initial: Array<OrdinalDatum>,
    {dropDataAfter, onUpdateData}: {dropDataAfter?: number, onUpdateData?: (name: string) => void} = {}
) {
    const data = new Subject<Ordinal2DChartData>()
    const dataSource = new Ordinal2DDataSource({
        initialData: [seriesFrom('row', initial), seriesFrom<OrdinalDatum>('quiet', [ordinalDatumOf(0, 'a', 9)])],
        generator: () => data,
        dropDataAfter,
        onUpdateData
    })
    dataSource.start()
    const emit = (name: string, ...points: Array<OrdinalDatum>) => data.next(ordinal2DChartDataOf(new Map([[name, points]])))
    return {dataSource, emit, points: (name = 'row') => Array.from(dataSource.series.get(name)!.data)}
}

describe('the data source for two category axes', () => {
    it('keeps the points, several of them for a cell', () => {
        const {emit, points} = sourceWith([ordinalDatumOf(0, 'a', 1)])
        emit('row', ordinalDatumOf(10, 'a', 2), ordinalDatumOf(11, 'b', 3))
        expect(points()).toEqual([ordinalDatumOf(0, 'a', 1), ordinalDatumOf(10, 'a', 2), ordinalDatumOf(11, 'b', 3)])
    })

    it('drops the old points, also those of rows that have gone quiet', () => {
        const {emit, points, dataSource} = sourceWith([ordinalDatumOf(0, 'a', 1)], {dropDataAfter: 25})
        emit('row', ordinalDatumOf(25, 'a', 2))
        expect(points('quiet')).toHaveLength(1)
        emit('row', ordinalDatumOf(30, 'a', 3))
        expect(points()).toEqual([ordinalDatumOf(25, 'a', 2), ordinalDatumOf(30, 'a', 3)])
        expect(points('quiet')).toEqual([])
        dataSource.setDropDataAfter(1)
        emit('row', ordinalDatumOf(31, 'a', 4), ordinalDatumOf(32, 'a', 5))
        expect(points()).toEqual([ordinalDatumOf(31, 'a', 4), ordinalDatumOf(32, 'a', 5)])
    })

    it('reports new points, and ignores series it doesn\'t have', () => {
        const updates: Array<string> = []
        const {dataSource, emit} = sourceWith([], {onUpdateData: name => updates.push(name)})
        emit('row', ordinalDatumOf(10, 'a', 1))
        emit('other', ordinalDatumOf(20, 'a', 1))
        expect(updates).toEqual(['row', 'other'])
        expect(Array.from(dataSource.series.keys())).toEqual(['row', 'quiet'])
    })

    it('knows the latest time', () => {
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

it('makes a point that is only an event count as 1', () => {
    expect(ordinalDatumOf(5, 'a')).toEqual({time: 5, ordinal: 'a', value: 1})
})

describe('points without a time', () => {
    it('are left out, so that they do not keep the older points from being dropped', () => {
        const source = new Ordinal2DDataSource({
            initialData: [seriesFrom('row', [ordinalDatumOf(3, 'a'), ordinalDatumOf(NaN, 'a')])],
            generator: () => from([[NaN, 4], [20, 25]]).pipe(
                map(times => ordinal2DChartDataOf(new Map([['row', times.map(time => ordinalDatumOf(time, 'a'))]])))
            ),
            dropDataAfter: 10,
        })
        expect(source.latestTime()).toBe(3)
        source.start()
        expect(source.latestTime()).toBe(25)
        expect(source.seriesList()[0].data.map(({time}) => time).toArray()).toEqual([20, 25])
    })
})
