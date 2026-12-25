import {Subject} from "rxjs";
import {continuous2DChartDataOf, type Continuous2DChartData} from "../observables/continuous2d";
import {type Continuous2DDatum, continuous2DDatumOf} from "../series/continuous2DSeries";
import {seriesFrom} from "../series/baseSeries";
import {Continuous2DDataSource} from "./continuous2DDataSource";

const at = (time: number): Continuous2DDatum => continuous2DDatumOf(1, 2, time, 3)

function sourceWith(initial: Record<string, Array<Continuous2DDatum>>, dropDataAfter?: number, onUpdateData?: (name: string) => void) {
    const data = new Subject<Continuous2DChartData>()
    const dataSource = new Continuous2DDataSource({
        initialData: Object.entries(initial).map(([name, points]) => seriesFrom(name, points)),
        generator: () => data,
        dropDataAfter,
        onUpdateData,
    })
    dataSource.start()
    return {
        dataSource,
        emit: (name: string, ...points: Array<Continuous2DDatum>) => data.next(continuous2DChartDataOf(new Map([[name, points]]))),
        times: (name: string) => Array.from(dataSource.series.get(name)!.data).map(({time}) => time),
    }
}

describe('the data source for points on two numeric axes', () => {
    it('adds the new points, and keeps them all by default', () => {
        const {emit, times} = sourceWith({a: [at(0)]})
        emit('a', at(10), at(100_000))
        expect(times('a')).toEqual([0, 10, 100_000])
    })

    it('drops old points of every series, including one that has gone quiet', () => {
        const {emit, times} = sourceWith({a: [at(0), at(40)], b: [at(0), at(90)]}, 100)
        emit('a', at(120))
        expect(times('a')).toEqual([40, 120])
        expect(times('b')).toEqual([90])
        emit('a', at(500))
        expect(times('b')).toEqual([])
    })

    it('can change how long the points are kept', () => {
        const {dataSource, emit, times} = sourceWith({a: [at(0), at(90)]}, 100)
        dataSource.setDropDataAfter(5)
        emit('a', at(100))
        expect(times('a')).toEqual([100])
    })

    it('reports new points, and ignores series it doesn\'t have', () => {
        const updates: Array<string> = []
        const {dataSource, emit} = sourceWith({a: []}, undefined, name => updates.push(name))
        emit('a', at(1))
        emit('other', at(2))
        expect(updates).toEqual(['a', 'other'])
        expect(Array.from(dataSource.series.keys())).toEqual(['a'])
    })


    it('knows the latest time', () => {
        expect(sourceWith({a: []}).dataSource.latestTime()).toBe(-Infinity)
        const {dataSource, emit} = sourceWith({a: [at(5)], b: [at(7)]})
        expect(dataSource.latestTime()).toBe(7)
        emit('a', at(10))
        expect(dataSource.latestTime()).toBe(10)
    })
})

describe('continuous2DChartDataOf', () => {
    it('finds the series\' names and the latest time', () => {
        const newPoints = new Map([['a', [at(3), at(1)]], ['b', [at(2)]]])
        expect(continuous2DChartDataOf(newPoints)).toEqual({seriesNames: new Set(['a', 'b']), maxTime: 3, newPoints})
        expect(continuous2DChartDataOf(new Map()).maxTime).toBe(-Infinity)
    })
})
