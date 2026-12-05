import {FastShiftArray} from "fast-shift-array";
import {scaleLinear, scaleLog} from "d3";
import type {Datum} from "../../series/timeSeries";
import {
    isLinearScale,
    lowerBound,
    type RasterRow,
    RasterTileLayer,
    rowsLayoutKey,
    spikeAt,
    TILE_WIDTH,
    type TileSurface
} from "./rasterTiles";
import type {ContinuousNumericAxis} from "../../axes/axes";

/** A fake tile surface that records the spike rectangles filled into it (in tile CSS pixels) */
interface FakeSurface extends TileSurface {
    rects: Array<{x: number, y: number, width: number, height: number, color: string}>
    /** The number of times the fill style was set */
    styleSets: number
}

function fakeSurfaceFactory(created: Array<FakeSurface>): (width: number, height: number) => TileSurface {
    return (width, height) => {
        let fillStyle = ''
        const surface: FakeSurface = {
            image: {surface: created.length} as unknown as CanvasImageSource,
            width,
            height,
            rects: [],
            styleSets: 0,
            resize: (w, h) => {
                surface.width = w
                surface.height = h
                surface.rects = []
            },
            context: {
                get fillStyle() {
                    return fillStyle
                },
                set fillStyle(style) {
                    fillStyle = String(style)
                    surface.styleSets += 1
                },
                setTransform: () => undefined,
                clearRect: () => undefined,
                fillRect: (x, y, w, h) => {
                    surface.rects.push({x, y, width: w, height: h, color: fillStyle})
                },
            },
        }
        created.push(surface)
        return surface
    }
}

/** Records the tiles composited (by their destination x), and the images drawn there */
function fakeTarget(): {
    drawImage: (image: CanvasImageSource, x: number) => void,
    drawn: Array<number>,
    images: Array<CanvasImageSource>
} {
    const drawn: Array<number> = []
    const images: Array<CanvasImageSource> = []
    return {
        drawImage: (image, x) => {
            drawn.push(x)
            images.push(image)
        },
        drawn,
        images,
    }
}

const spikes = (...times: Array<number>): FastShiftArray<Datum> =>
    FastShiftArray.fromArray(times.map(x => ({x, y: 0})))

function row(name: string, data: FastShiftArray<Datum>, y1 = 0): RasterRow {
    return {name, data, y1, y2: y1 + 10, lineWidth: 2, color: 'red'}
}

// 1 pixel per ms: each tile covers 256 ms
const PX_PER_MS = 1

/** All the spike times drawn into the layer's surfaces, recovered from the rectangles' x */
function drawnSpikeCount(surfaces: Array<FakeSurface>): number {
    return surfaces.reduce((count, surface) => count + surface.rects.length, 0)
}

describe('raster tiles', () => {
    test('lowerBound finds the first datum at or after a time', () => {
        const data = spikes(10, 20, 20, 30)
        expect(lowerBound(data, 5)).toBe(0)
        expect(lowerBound(data, 10)).toBe(0)
        expect(lowerBound(data, 15)).toBe(1)
        expect(lowerBound(data, 20)).toBe(1)
        expect(lowerBound(data, 31)).toBe(4)
        expect(lowerBound(spikes(), 1)).toBe(0)
    })

    test('isLinearScale accepts linear scales, and rejects log and degenerate ones', () => {
        expect(isLinearScale(scaleLinear().domain([0, 100]).range([0, 500]))).toBe(true)
        expect(isLinearScale(scaleLog().domain([1, 1000]).range([0, 500]))).toBe(false)
        expect(isLinearScale(scaleLinear().domain([0, 0]).range([0, 500]))).toBe(false)
    })

    test('rowsLayoutKey changes with the layout, but not the data', () => {
        const key = rowsLayoutKey([row('a', spikes(1))], 100, 2)
        expect(rowsLayoutKey([row('a', spikes(1, 2, 3))], 100, 2)).toBe(key)
        expect(rowsLayoutKey([row('a', spikes(1), 5)], 100, 2)).not.toBe(key)
        expect(rowsLayoutKey([{...row('a', spikes(1)), color: 'blue'}], 100, 2)).not.toBe(key)
        expect(rowsLayoutKey([row('a', spikes(1))], 120, 2)).not.toBe(key)
    })

    test('the visible tiles are built from the data, each spike in exactly one tile', () => {
        const surfaces: Array<FakeSurface> = []
        const rows = [row('a', spikes(0, 100, 255.9, 256, 300, 600)), row('b', spikes(50, 511, 512), 20)]
        const layer = new RasterTileLayer('k', PX_PER_MS, 100, 1, rows, fakeSurfaceFactory(surfaces))

        const target = fakeTarget()
        // tiles 0, 1, and 2 (the start and end keep clear of the neighboring tiles' padding)
        expect(layer.composite(target, 0, 10, 700, rows)).toBe(true)
        expect(surfaces).toHaveLength(3)
        expect(drawnSpikeCount(surfaces)).toBe(9)

        // a spike's rectangle is centered on its x-coordinate in the tile, which is offset by the
        // padding; the spike at 256 ms is at the left edge of tile 1, and the one at 255.9 ms at the
        // right edge of tile 0
        const padding = 2  // ceil(lineWidth / 2) + 1
        const centers = (surface: FakeSurface): Array<number> => surface.rects.map(rect => rect.x + 1)
        expect(centers(surfaces[0])).toEqual([0, 100, 255.9, 50].map(x => x + padding))
        expect(centers(surfaces[1])).toEqual([256, 300, 511].map(x => x - TILE_WIDTH + padding))
        expect(centers(surfaces[2])).toEqual([600, 512].map(x => x - 2 * TILE_WIDTH + padding))
        // the tiles are placed at their time's x-coordinate, less the padding
        expect(target.drawn.slice(0, 3)).toEqual([-padding, TILE_WIDTH - padding, 2 * TILE_WIDTH - padding])
    })

    test('only the new spikes are drawn on update, setting the fill style once per tile and color', () => {
        const surfaces: Array<FakeSurface> = []
        const a = spikes(10, 20)
        const b = spikes(30)
        const rows = [row('a', a), row('b', b, 20)]
        const layer = new RasterTileLayer('k', PX_PER_MS, 100, 1, rows, fakeSurfaceFactory(surfaces))
        layer.composite(fakeTarget(), 0, 10, 200, rows)
        expect(surfaces).toHaveLength(1)
        expect(drawnSpikeCount(surfaces)).toBe(3)
        const styleSetsBefore = surfaces[0].styleSets

        a.push({x: 40, y: 0}, {x: 50, y: 0})
        b.push({x: 45, y: 0})
        expect(layer.matches('k', PX_PER_MS, rows)).toBe(true)
        layer.update(rows)
        expect(drawnSpikeCount(surfaces)).toBe(6)
        expect(surfaces[0].styleSets - styleSetsBefore).toBe(1)

        // nothing new, nothing drawn
        layer.update(rows)
        layer.composite(fakeTarget(), 0, 10, 200, rows)
        expect(drawnSpikeCount(surfaces)).toBe(6)
    })

    test('a new spike whose tile is not yet visible is drawn when its tile is created', () => {
        const surfaces: Array<FakeSurface> = []
        const a = spikes(10)
        const rows = [row('a', a)]
        const layer = new RasterTileLayer('k', PX_PER_MS, 100, 1, rows, fakeSurfaceFactory(surfaces))
        layer.composite(fakeTarget(), 0, 10, 200, rows)

        a.push({x: 400, y: 0})
        layer.update(rows)
        expect(drawnSpikeCount(surfaces)).toBe(1)

        // scroll so that 400 ms is visible: tile 1 is created, holding it (once)
        layer.composite(fakeTarget(), -200, 200, 450, rows)
        expect(surfaces).toHaveLength(2)
        expect(surfaces[1].rects.map(rect => rect.x + 1)).toEqual([400 - TILE_WIDTH + 2])
        expect(drawnSpikeCount(surfaces)).toBe(2)
    })

    test('a rebuilt tile fills each spike on its own, as incremental drawing does', () => {
        // overlapping spikes (1 ms apart, 2 px wide, at 1 px/ms) of a translucent color must each be
        // filled separately, so that their overlap darkens the same way however the tile was drawn
        const rebuiltSurfaces: Array<FakeSurface> = []
        const all = [{...row('a', spikes(10, 11, 12)), color: 'rgba(255,0,0,0.5)'}]
        new RasterTileLayer('k', PX_PER_MS, 100, 1, all, fakeSurfaceFactory(rebuiltSurfaces))
            .composite(fakeTarget(), 0, 10, 200, all)

        const incrementalSurfaces: Array<FakeSurface> = []
        const data = spikes(10)
        const some = [{...row('a', data), color: 'rgba(255,0,0,0.5)'}]
        const layer = new RasterTileLayer('k', PX_PER_MS, 100, 1, some, fakeSurfaceFactory(incrementalSurfaces))
        layer.composite(fakeTarget(), 0, 10, 200, some)
        data.push({x: 11, y: 0})
        layer.update(some)
        data.push({x: 12, y: 0})
        layer.update(some)

        expect(rebuiltSurfaces[0].rects).toHaveLength(3)
        expect(rebuiltSurfaces[0].rects).toEqual(incrementalSurfaces[0].rects)
    })

    test('a tile rebuilt for a view is placed and drawn exactly as the one built while scrolling to it', () => {
        // a fractional scale, a 2x display, and a plot 1100 px wide showing 20 s
        const pxPerMs = 1100 / 20_000
        const dpr = 2
        const view = (start: number): {originX: number, start: number, end: number} =>
            ({originX: -start * pxPerMs, start, end: start + 20_000})
        const spikeTimes = Array.from({length: 600}, (_, i) => 37.3 * i + (i % 7) * 3.1)

        // scrolling: the spikes arrive in batches, as the view's end follows the latest time
        const scrolledSurfaces: Array<FakeSurface> = []
        const data = spikes()
        const rows = [{...row('a', data), color: 'rgba(0,0,0,0.5)'}]
        let layer: RasterTileLayer | undefined
        let target = fakeTarget()
        for (let batch = 0; batch < spikeTimes.length; batch += 25) {
            spikeTimes.slice(batch, batch + 25).forEach(x => data.push({x, y: 0}))
            const {originX, start, end} = view(Math.max(0, data.get(data.length - 1)!.x - 20_000) + 0.37)
            if (layer === undefined) {
                layer = new RasterTileLayer('k', pxPerMs, 100, dpr, rows, fakeSurfaceFactory(scrolledSurfaces))
            } else {
                layer.update(rows)
            }
            target = fakeTarget()
            layer.composite(target, originX, start, end, rows)
        }
        const finalStart = Math.max(0, spikeTimes[spikeTimes.length - 1] - 20_000) + 0.37

        // rebuilt from scratch for the same final view (e.g. after zooming in and resetting)
        const rebuiltSurfaces: Array<FakeSurface> = []
        const rebuilt = new RasterTileLayer('k', pxPerMs, 100, dpr, rows, fakeSurfaceFactory(rebuiltSurfaces))
        const rebuiltTarget = fakeTarget()
        const {originX, start, end} = view(finalStart)
        rebuilt.composite(rebuiltTarget, originX, start, end, rows)

        // the same tiles, at the same places, holding the same marks
        const marksOf = (surfaces: Array<FakeSurface>, image: CanvasImageSource): FakeSurface['rects'] =>
            surfaces[(image as unknown as {surface: number}).surface].rects
                .slice()
                .sort((a, b) => a.x - b.x)
        expect(rebuiltTarget.drawn).toEqual(target.drawn)
        rebuiltTarget.images.forEach((image, i) =>
            expect(marksOf(rebuiltSurfaces, image)).toEqual(marksOf(scrolledSurfaces, target.images[i]))
        )
    })

    test('tiles scrolled out of view are evicted', () => {
        const surfaces: Array<FakeSurface> = []
        const rows = [row('a', spikes(10))]
        const layer = new RasterTileLayer('k', PX_PER_MS, 100, 1, rows, fakeSurfaceFactory(surfaces))
        layer.composite(fakeTarget(), 0, 10, 500, rows)
        expect(layer.tileCount).toBe(2)
        layer.composite(fakeTarget(), -2000, 2000, 2500, rows)
        expect(layer.tileCount).toBe(3)
    })

    test('the tiles holding spikes the data source dropped are rebuilt without them', () => {
        const surfaces: Array<FakeSurface> = []
        const a = spikes(10, 20, 300)
        const rows = [row('a', a)]
        const layer = new RasterTileLayer('k', PX_PER_MS, 100, 1, rows, fakeSurfaceFactory(surfaces))
        layer.composite(fakeTarget(), 0, 10, 400, rows)
        expect(surfaces).toHaveLength(2)

        a.shift()
        layer.update(rows)
        layer.composite(fakeTarget(), 0, 10, 400, rows)
        // tile 0 was rebuilt (reusing its surface) with only the spike at 20 ms; tile 1 was kept
        expect(surfaces).toHaveLength(2)
        expect(surfaces[0].rects.map(rect => rect.x + 1)).toEqual([20 + 2])
        expect(surfaces[1].rects.map(rect => rect.x + 1)).toEqual([300 - TILE_WIDTH + 2])
    })

    test('the layer no longer matches when the scale, layout, or data change', () => {
        const a = spikes(10, 20)
        const rows = [row('a', a)]
        const layer = new RasterTileLayer('k', PX_PER_MS, 100, 1, rows, fakeSurfaceFactory([]))
        expect(layer.matches('k', PX_PER_MS * (1 + 1e-12), rows)).toBe(true)
        expect(layer.matches('k', PX_PER_MS * 1.01, rows)).toBe(false)
        expect(layer.matches('other', PX_PER_MS, rows)).toBe(false)
        expect(layer.matches('k', PX_PER_MS, [row('a', spikes(10, 20))])).toBe(false)
        expect(layer.matches('k', PX_PER_MS, [row('a', spikes(5))])).toBe(false)
    })

    test('spikeAt finds the spike nearest the mouse within the hit radius', () => {
        const scale = scaleLinear().domain([0, 100]).range([0, 100])
        const xAxis = {scale} as unknown as ContinuousNumericAxis
        const rows = [
            {row: row('a', spikes(10, 20, 30)), xAxis, hitRadius: 4},
            {row: row('b', spikes(50), 20), xAxis, hitRadius: 4},
        ]
        const dimensions = {width: 100, height: 100}
        expect(spikeAt(21, 5, dimensions, rows)).toEqual({name: 'a', index: 1})
        expect(spikeAt(29, 5, dimensions, rows)).toEqual({name: 'a', index: 2})
        expect(spikeAt(25, 5, dimensions, rows)).toBeUndefined()
        expect(spikeAt(50, 25, dimensions, rows)).toEqual({name: 'b', index: 0})
        expect(spikeAt(50, 5, dimensions, rows)).toBeUndefined()
        expect(spikeAt(-1, 5, dimensions, rows)).toBeUndefined()
    })
})
