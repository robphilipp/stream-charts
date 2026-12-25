import {scaleBand} from "d3";
import {ordinalDatumOf} from "../../series/ordinalSeries";
import {automaticRange, cellsByIndex, type Band, bandAt, ordinalCellRectangles, visibleBands, visibleValuesOf} from "./ordinalCells";

const band = (category: string, start: number, size: number): Band => ({category, start, size})
const columnsOf = (...bands: Array<Band>) => new Map(bands.map(b => [b.category, b]))

describe('the cells of a heatmap with two category axes', () => {
    describe('visibleBands', () => {
        it('places the categories next to each other', () => {
            const scale = scaleBand<string>().domain(['a', 'b']).range([0, 100])
            expect(visibleBands(scale, 100, 1)).toEqual([band('a', 0, 50), band('b', 50, 50)])
        })

        it('leaves out the categories that are off the screen (when zoomed in)', () => {
            // each category is 100 wide: a: -150 to -50, b: -50 to 50, c: 50 to 150, d: 150 to 250
            const scale = scaleBand<string>().domain(['a', 'b', 'c', 'd']).range([-150, 250])
            expect(visibleBands(scale, 100, 1)).toEqual([band('b', -50, 100), band('c', 50, 100)])
        })

        it('leaves no gaps, or overlaps, when the categories don\'t fall on whole pixels', () => {
            const categories = Array.from({length: 75}, (_, i) => `${i}`)
            const bands = visibleBands(scaleBand<string>().domain(categories).range([0, 1000]), 1000, 2)
            expect(bands).toHaveLength(75)
            bands.slice(1).forEach(({start}, i) => expect(start).toBeCloseTo(bands[i].start + bands[i].size, 10))
            // (whole device pixels)
            bands.forEach(({start}) => expect(start * 2).toBe(Math.round(start * 2)))
        })
    })

    it('finds the category at a coordinate', () => {
        const bands = [band('a', 0, 50), band('b', 50, 50)]
        expect(bandAt(bands, 0)?.category).toBe('a')
        expect(bandAt(bands, 49.9)?.category).toBe('a')
        expect(bandAt(bands, 50)?.category).toBe('b')
        expect(bandAt(bands, 100)).toBeUndefined()
        expect(bandAt(bands, -1)).toBeUndefined()
    })

    it('lays out the cells by color, without missing values, or categories that aren\'t visible', () => {
        const rows = [{
            band: band('row', 10, 5),
            columns: columnsOf(band('a', 0, 20), band('b', 20, 20), band('c', 40, 20)),
            cells: [ordinalDatumOf(1, 'c', 1), ordinalDatumOf(1, 'a', 0), ordinalDatumOf(1, 'b', NaN), ordinalDatumOf(1, 'elsewhere', 1)],
        }]
        expect(ordinalCellRectangles(rows, [0, 1], 2)).toEqual([[0, 10, 20, 5], [40, 10, 20, 5]])
        expect(visibleValuesOf(rows)).toEqual([1, 0])
    })

    describe('automaticRange', () => {
        it('starts at 0 when no value is negative', () => {
            expect(automaticRange(undefined, [3, 5, 9], 1)).toEqual({range: [0, 9], settled: true})
        })

        it('spans the negative values too, and always includes 0', () => {
            expect(automaticRange(undefined, [-4, 5], 1)).toEqual({range: [-4, 5], settled: true})
            expect(automaticRange(undefined, [-4, -2], 1)).toEqual({range: [-4, 0], settled: true})
        })

        it('widens at once, and narrows smoothly until it settles', () => {
            expect(automaticRange([-1, 1], [-2, 2], 1)).toEqual({range: [-2, 2], settled: true})

            let current = automaticRange([-2, 2], [-1, 1], 1)
            expect(current.settled).toBe(false)
            expect(current.range[0]).toBeCloseTo(-1.95)
            expect(current.range[1]).toBeCloseTo(1.95)
            for (let i = 0; i < 500 && !current.settled; i++) current = automaticRange(current.range, [-1, 1], 1)
            expect(current).toEqual({range: [-1, 1], settled: true})
        })

        it('keeps the range when there are no values', () => {
            expect(automaticRange(undefined, [], 0.99)).toEqual({range: [0, 1], settled: true})
            expect(automaticRange([-3, 3], [], 0.99)).toEqual({range: [-3, 3], settled: true})
        })
    })
})

describe('cellsByIndex', () => {
    it('finds the cells by the places of their categories on the axes', () => {
        const cell = (ordinal: string, value: number) => ({time: 0, ordinal, value})
        const cells = cellsByIndex(
            [{category: 'r2', cells: [cell('c3', 5), cell('c1', 6), cell('other', 7)]}, {category: 'other', cells: [cell('c1', 8)]}],
            ['c1', 'c2', 'c3'],
            ['r1', 'r2']
        )
        expect(Array.from(cells.keys())).toEqual([1])
        expect(cells.get(1)).toEqual(new Map([[2, cell('c3', 5)], [0, cell('c1', 6)]]))
    })
})
