import type {FastShiftArray} from "fast-shift-array";
import type {Datum} from "../../series/timeSeries";
import type {ContinuousNumericAxis} from "../../axes/axes";
import type {Dimensions} from "../../styling/margins";

/*
 * Incremental drawing for the RasterPlot.
 *
 * Re-stroking every spike in the time window on every animation frame costs O(spikes) per frame,
 * which, at a few thousand spikes a second and a 20 s window, is tens of thousands of draw calls a
 * frame. Instead, the spikes are pre-rendered into offscreen "time tiles": each tile is a small
 * canvas that covers a fixed span of time (TILE_WIDTH pixels at the current time-scale). Every frame
 * then just composites the visible tiles onto the chart's canvas (a handful of `drawImage` calls),
 * and only the spikes that arrived since the last frame are drawn (into their tiles).
 *
 * Because a tile's position is computed from the x-axis' scale every frame (rather than shifting
 * one canvas onto itself), scrolling accumulates no rounding error. The tiles are thrown away, and
 * rebuilt from the data, only when something other than a time-translation changes: the time
 * scale (zoom, resize), the rows' layout or style, the series filter, or the data being replaced.
 */

/** The width, in CSS pixels, of the time span that each tile covers */
export const TILE_WIDTH = 256

/** At most this many tiles are kept; a time window needing more falls back to drawing directly */
export const MAX_TILES = 64

/**
 * One row of the raster: a series' spikes, where they're drawn (in plot coordinates), and how
 */
export interface RasterRow {
    /** The series' name */
    name: string
    /** The series' spikes, ordered by time */
    data: FastShiftArray<Datum>
    /** The top of the row's spike lines (plot coordinates) */
    y1: number
    /** The bottom of the row's spike lines (plot coordinates) */
    y2: number
    /** The width of a spike line, in CSS pixels */
    lineWidth: number
    /** The color of the spike lines */
    color: string
}

/**
 * The (minimal) 2D drawing context the tiles need, so that tests can hand in a fake
 */
export interface TileContext2D {
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void
    clearRect(x: number, y: number, width: number, height: number): void
    fillRect(x: number, y: number, width: number, height: number): void
    fillStyle: string | CanvasGradient | CanvasPattern
}

/**
 * The offscreen surface backing a tile
 */
export interface TileSurface {
    /** The image composited onto the chart's canvas */
    image: CanvasImageSource
    /** The surface's 2D context */
    context: TileContext2D
    /** The surface's width, in device pixels */
    width: number
    /** The surface's height, in device pixels */
    height: number
    /** Resizes the surface (which also clears it) */
    resize: (width: number, height: number) => void
}

/** Creates a tile's surface, of the specified size, in device pixels */
export type TileSurfaceFactory = (width: number, height: number) => TileSurface

/**
 * Creates tile surfaces backed by (detached) `<canvas>` elements
 * @param width The width of the surface, in device pixels
 * @param height The height of the surface, in device pixels
 * @return The tile surface
 * @throws Error when the canvas has no 2D context
 */
export function canvasTileSurface(width: number, height: number): TileSurface {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (context === null) {
        throw new Error("Unable to acquire a 2D rendering context for a raster tile")
    }
    const surface: TileSurface = {
        image: canvas,
        context,
        width,
        height,
        resize: (w, h) => {
            canvas.width = w
            canvas.height = h
            surface.width = w
            surface.height = h
        }
    }
    return surface
}

/**
 * Finds the index of the first datum whose time is greater than or equal to the specified time
 * (binary search), using `get` to stay off the array's index proxy.
 * @param data The data, ordered by time
 * @param time The time
 * @return The index of the first datum at or after the time (the data's length when there is none)
 */
export function lowerBound(data: FastShiftArray<Datum>, time: number): number {
    let low = 0
    let high = data.length
    while (low < high) {
        const mid = (low + high) >>> 1
        if ((data.get(mid) as Datum).x < time) {
            low = mid + 1
        } else {
            high = mid
        }
    }
    return low
}

/**
 * Determines whether a continuous scale is linear (the tiles rely on a constant pixels-per-time)
 * @param scale The scale
 * @return `true` when the scale is linear, and its domain and range aren't degenerate
 */
export function isLinearScale(scale: {(value: number): number | undefined, domain(): Array<number>, range(): Array<number>}): boolean {
    const [d0, d1] = scale.domain()
    const [r0, r1] = scale.range()
    if (!isFinite(d0) || !isFinite(d1) || d1 <= d0 || !isFinite(r0) || !isFinite(r1) || r1 <= r0) return false
    const probe = (fraction: number): boolean => {
        const value = scale(d0 + (d1 - d0) * fraction)
        return value !== undefined && Math.abs(value - (r0 + (r1 - r0) * fraction)) <= 1e-6 * (r1 - r0)
    }
    return probe(0.25) && probe(0.5) && probe(0.75)
}

/**
 * Collects the spike rectangles to draw into one context, grouped by color, so that the fill
 * style is set once per color. Each spike is filled with its own `fillRect` (much cheaper than
 * the `stroke` per spike it replaces), rather than all of a color's spikes with one path: with a
 * translucent color, the overlapping rectangles of one path are painted only once, whereas
 * separately filled ones darken where they overlap. Filling each spike on its own makes a tile
 * look the same whether it was rebuilt in one go or drawn up incrementally, batch by batch.
 */
class SpikeBatch {
    private readonly rectsByColor = new Map<string, Array<number>>()

    add(color: string, x: number, y: number, width: number, height: number): void {
        let rects = this.rectsByColor.get(color)
        if (rects === undefined) {
            rects = []
            this.rectsByColor.set(color, rects)
        }
        rects.push(x, y, width, height)
    }

    isEmpty(): boolean {
        return this.rectsByColor.size === 0
    }

    fill(context: TileContext2D): void {
        this.rectsByColor.forEach((rects, color) => {
            context.fillStyle = color
            for (let i = 0; i < rects.length; i += 4) {
                context.fillRect(rects[i], rects[i + 1], rects[i + 2], rects[i + 3])
            }
        })
        this.rectsByColor.clear()
    }
}

/**
 * Draws the spikes of the rows that fall within the specified time interval directly onto a
 * context, batched by color. Used for the hover-highlight overlay, and as the fallback when the
 * tiles can't be used (a non-linear time scale, or incremental drawing turned off).
 * @param context The context to draw on (in plot coordinates)
 * @param rows The rows to draw
 * @param xScale Maps a time to its x-coordinate (plot coordinates)
 * @param start The start of the time interval to draw
 * @param end The end of the time interval to draw
 */
export function drawRows(
    context: TileContext2D,
    rows: Array<RasterRow>,
    xScale: (time: number) => number,
    start: number,
    end: number,
): void {
    const batch = new SpikeBatch()
    rows.forEach(row => {
        const {data, y1, y2, lineWidth, color} = row
        const halfWidth = lineWidth / 2
        for (let i = lowerBound(data, start); i < data.length; i++) {
            const time = (data.get(i) as Datum).x
            if (time > end) break
            batch.add(color, xScale(time) - halfWidth, y1, lineWidth, y2 - y1)
        }
    })
    batch.fill(context)
}

/**
 * A key describing everything about the rows, other than their data, that ends up in the tiles'
 * pixels. When it changes, the tiles must be rebuilt.
 * @param rows The rows
 * @param height The plot's height
 * @param dpr The device-pixel ratio
 * @return The key
 */
export function rowsLayoutKey(rows: Array<RasterRow>, height: number, dpr: number): string {
    let key = `${height}|${dpr}`
    for (const row of rows) {
        key += `|${row.name}:${row.y1}:${row.y2}:${row.lineWidth}:${row.color}`
    }
    return key
}

interface Tile {
    surface: TileSurface
    hasSpikes: boolean
}

/**
 * The tiles for the rows plotted against one time (x) axis, valid for one time-scale (pixels per
 * unit time) and one row layout. Create a new layer when either changes (see {@link matches}).
 *
 * Each frame: call {@link update} to draw the newly arrived spikes into the existing tiles (and
 * discard the tiles holding spikes the data source dropped), and then {@link composite} to draw
 * the visible tiles (creating missing ones from the data).
 */
export class RasterTileLayer {
    private readonly tiles = new Map<number, Tile>()
    /** A pool of surfaces of evicted tiles, for reuse */
    private readonly spareSurfaces: Array<TileSurface> = []
    /** For each row, the time of the latest spike drawn (or to be drawn, when its tile is created) */
    private readonly drawnThrough = new Map<string, number>()
    /** For each row, the time of its earliest spike (to detect spikes dropped by the data source) */
    private readonly firstTimes = new Map<string, number>()
    /** For each row, its data (to detect data being replaced) */
    private readonly dataOf = new Map<string, FastShiftArray<Datum>>()
    /** The padding, in CSS pixels, either side of each tile, for the spikes overhanging its edges */
    private readonly padding: number
    private readonly tileTime: number
    private readonly createSurface: TileSurfaceFactory
    /** The rows' layout key (see {@link rowsLayoutKey}) that the tiles were drawn with */
    readonly layoutKey: string
    /** The time scale, in pixels per unit time, that the tiles were drawn at */
    readonly pxPerTime: number
    /**
     * The time at the left edge of tile 0. It's fixed (rather than, say, the start of the time
     * window when the layer was created), so that the tiles form the same grid for a time scale
     * however and whenever they were built. A tile's pixels and its (device-pixel snapped)
     * position then depend only on the time scale and the view: a tile rebuilt after a zoom, pan,
     * or reset is drawn exactly as the one built incrementally while the plot scrolled.
     */
    readonly origin = 0
    /** The tiles' height, in CSS pixels */
    readonly height: number
    /** The device-pixel ratio the tiles were drawn at */
    readonly dpr: number

    /**
     * @param layoutKey The rows' layout key (see {@link rowsLayoutKey})
     * @param pxPerTime The time scale, in pixels per unit time
     * @param height The tiles' height, in CSS pixels (the plot's height)
     * @param dpr The device-pixel ratio
     * @param rows The rows (their current data is considered drawn, and is drawn as tiles are created)
     * @param createSurface Creates a tile's surface
     */
    constructor(
        layoutKey: string,
        pxPerTime: number,
        height: number,
        dpr: number,
        rows: Array<RasterRow>,
        createSurface: TileSurfaceFactory = canvasTileSurface,
    ) {
        this.layoutKey = layoutKey
        this.pxPerTime = pxPerTime
        this.height = height
        this.dpr = dpr
        this.createSurface = createSurface
        this.padding = Math.ceil(rows.reduce((max, row) => Math.max(max, row.lineWidth), 1) / 2) + 1
        this.tileTime = TILE_WIDTH / pxPerTime
        rows.forEach(row => {
            this.dataOf.set(row.name, row.data)
            this.firstTimes.set(row.name, row.data.length > 0 ? (row.data.get(0) as Datum).x : Infinity)
            this.drawnThrough.set(
                row.name,
                row.data.length > 0 ? (row.data.get(row.data.length - 1) as Datum).x : -Infinity
            )
        })
    }

    /**
     * Determines whether this layer can still be used for the rows, time scale, and layout
     * @param layoutKey The rows' current layout key
     * @param pxPerTime The current time scale, in pixels per unit time
     * @param rows The rows
     * @return `true` when the layer is still valid; `false` when it must be replaced
     */
    matches(layoutKey: string, pxPerTime: number, rows: Array<RasterRow>): boolean {
        if (layoutKey !== this.layoutKey) return false
        if (Math.abs(pxPerTime - this.pxPerTime) > 1e-9 * this.pxPerTime) return false
        // the data was replaced (e.g. a new data source, or the data was cleared), or the times
        // went backwards
        return rows.every(row =>
            this.dataOf.get(row.name) === row.data &&
            (row.data.length === 0 ||
                (row.data.get(row.data.length - 1) as Datum).x >= (this.drawnThrough.get(row.name) ?? -Infinity))
        )
    }

    /** The number of tiles currently held */
    get tileCount(): number {
        return this.tiles.size
    }

    /**
     * The index of the tile holding the spike at the specified time
     * @param time The time
     * @return The tile's index
     */
    tileIndexOf(time: number): number {
        return Math.floor((time - this.origin) * this.pxPerTime / TILE_WIDTH)
    }

    /**
     * Brings the tiles up to date with the rows' data: discards the tiles holding spikes that the
     * data source has since dropped (they're rebuilt from the data when they're next visible), and
     * draws the spikes that arrived since the last update into the tiles that exist (a spike whose
     * tile doesn't exist is drawn when that tile is created).
     * @param rows The rows (with the same layout as when the layer was created)
     */
    update(rows: Array<RasterRow>): void {
        // discard the tiles holding dropped spikes
        rows.forEach(row => {
            const first = row.data.length > 0 ? (row.data.get(0) as Datum).x : Infinity
            const previous = this.firstTimes.get(row.name) ?? Infinity
            if (first > previous && this.tiles.size > 0) {
                const from = this.tileIndexOf(previous)
                const to = this.tileIndexOf(Math.min(first, this.drawnThrough.get(row.name) ?? first))
                this.tiles.forEach((tile, index) => {
                    if (index >= from && index <= to) this.evict(index, tile)
                })
            }
            this.firstTimes.set(row.name, first)
        })

        // draw the new spikes into their (existing) tiles
        const batches = new Map<number, SpikeBatch>()
        rows.forEach(row => {
            const {name, data} = row
            const through = this.drawnThrough.get(name) ?? -Infinity
            // the new spikes are at the end, so walk back to the first one
            let i = data.length
            while (i > 0 && (data.get(i - 1) as Datum).x > through) i--
            if (i === data.length) return

            for (; i < data.length; i++) {
                const time = (data.get(i) as Datum).x
                const index = this.tileIndexOf(time)
                if (!this.tiles.has(index)) continue
                let batch = batches.get(index)
                if (batch === undefined) {
                    batch = new SpikeBatch()
                    batches.set(index, batch)
                }
                this.addSpike(batch, row, index, time)
            }
            this.drawnThrough.set(name, (data.get(data.length - 1) as Datum).x)
        })
        batches.forEach((batch, index) => {
            const tile = this.tiles.get(index) as Tile
            batch.fill(tile.surface.context)
            tile.hasSpikes = true
        })
    }

    /**
     * Draws the tiles visible in the time interval onto the context, creating the missing ones
     * from the rows' data, and evicting the ones no longer visible.
     * @param context The context to draw onto, in plot coordinates (CSS pixels)
     * @param originX The x-coordinate (plot coordinates) of the layer's origin time
     * @param start The start of the visible time interval
     * @param end The end of the visible time interval
     * @param rows The rows (with the same layout as when the layer was created)
     * @return `true` when the tiles were drawn; `false` when the interval needs too many tiles
     * (and nothing was drawn)
     */
    composite(
        context: {drawImage(image: CanvasImageSource, dx: number, dy: number, dw: number, dh: number): void},
        originX: number,
        start: number,
        end: number,
        rows: Array<RasterRow>
    ): boolean {
        const left = (start - this.origin) * this.pxPerTime
        const right = (end - this.origin) * this.pxPerTime
        const first = Math.floor((left - this.padding) / TILE_WIDTH)
        const last = Math.floor((right + this.padding) / TILE_WIDTH)
        if (last - first + 1 > MAX_TILES) return false

        this.tiles.forEach((tile, index) => {
            if (index < first || index > last) this.evict(index, tile)
        })

        for (let index = first; index <= last; index++) {
            const tile = this.tiles.get(index) ?? this.createTile(index, rows)
            if (!tile.hasSpikes) continue
            // snap to device pixels, so that the tile's pixels map one-to-one onto the canvas'
            const x = Math.round((originX + index * TILE_WIDTH - this.padding) * this.dpr) / this.dpr
            context.drawImage(
                tile.surface.image,
                x, 0,
                tile.surface.width / this.dpr, tile.surface.height / this.dpr
            )
        }
        return true
    }

    /** Releases the tiles */
    dispose(): void {
        this.tiles.clear()
        this.spareSurfaces.length = 0
    }

    private addSpike(batch: SpikeBatch, row: RasterRow, index: number, time: number): void {
        const x = (time - this.origin) * this.pxPerTime - index * TILE_WIDTH + this.padding
        batch.add(row.color, x - row.lineWidth / 2, row.y1, row.lineWidth, row.y2 - row.y1)
    }

    private createTile(index: number, rows: Array<RasterRow>): Tile {
        const width = Math.ceil((TILE_WIDTH + 2 * this.padding) * this.dpr)
        const height = Math.max(1, Math.ceil(this.height * this.dpr))
        const spare = this.spareSurfaces.pop()
        let surface: TileSurface
        if (spare !== undefined) {
            surface = spare
            // resizing also clears the surface (and resets its transform)
            surface.resize(width, height)
        } else {
            surface = this.createSurface(width, height)
        }
        surface.context.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)

        // draw the spikes already received that fall in this tile
        const batch = new SpikeBatch()
        const tileStart = this.origin + index * this.tileTime
        rows.forEach(row => {
            const {data, name} = row
            const through = this.drawnThrough.get(name) ?? -Infinity
            // start a bit early, and then use the same assignment (`tileIndexOf`) as the
            // incremental updates, so that a spike on a tile boundary lands in exactly one tile
            for (let i = lowerBound(data, tileStart - this.tileTime / TILE_WIDTH); i < data.length; i++) {
                const time = (data.get(i) as Datum).x
                if (time > through) break
                const tileIndex = this.tileIndexOf(time)
                if (tileIndex < index) continue
                if (tileIndex > index) break
                this.addSpike(batch, row, index, time)
            }
        })
        const tile: Tile = {surface, hasSpikes: !batch.isEmpty()}
        batch.fill(surface.context)
        this.tiles.set(index, tile)
        return tile
    }

    private evict(index: number, tile: Tile): void {
        this.tiles.delete(index)
        if (this.spareSurfaces.length < 4) this.spareSurfaces.push(tile.surface)
    }
}

/**
 * A drawn row, for hit-testing the mouse against its spikes
 */
export interface HitRow {
    /** The row, as drawn (in plot coordinates) */
    row: RasterRow
    /** The row's x-axis, whose scale maps the spike times to x-coordinates */
    xAxis: ContinuousNumericAxis
    /** How far (in pixels) from a spike line the mouse still counts as over it */
    hitRadius: number
}

/**
 * Finds the spike under the mouse. A spike is a vertical segment, from `y1` to `y2` at its time's
 * x-coordinate; the mouse is over it when within the row's hit radius of that segment. Rather
 * than testing every spike, this finds the nearest spikes in time with a binary search.
 * @param x The mouse's x-coordinate, in plot coordinates
 * @param y The mouse's y-coordinate, in plot coordinates
 * @param plotDimensions The dimensions of the plot area (nothing outside it is hit)
 * @param rows The drawn rows (later rows take precedence, as they're drawn over earlier ones)
 * @return The name of the series and the index of the spike in its data, or `undefined` when the
 * mouse isn't over a spike
 */
export function spikeAt(
    x: number,
    y: number,
    plotDimensions: Dimensions,
    rows: Array<HitRow>
): {name: string, index: number} | undefined {
    if (x < 0 || x > plotDimensions.width || y < 0 || y > plotDimensions.height) return undefined

    for (let r = rows.length - 1; r >= 0; r--) {
        const {row: {name, data, y1, y2}, xAxis, hitRadius} = rows[r]
        const dy = y < y1 ? y1 - y : (y > y2 ? y - y2 : 0)
        if (dy > hitRadius || data.length === 0) continue

        const reach = Math.sqrt(hitRadius * hitRadius - dy * dy)
        const next = lowerBound(data, xAxis.scale.invert(x))
        let bestIndex = -1
        let bestDistance = reach
        for (let index = Math.max(0, next - 1); index <= Math.min(data.length - 1, next); index++) {
            const distance = Math.abs(xAxis.scale((data.get(index) as Datum).x) - x)
            if (distance <= bestDistance) {
                bestDistance = distance
                bestIndex = index
            }
        }
        if (bestIndex >= 0) return {name, index: bestIndex}
    }
    return undefined
}
