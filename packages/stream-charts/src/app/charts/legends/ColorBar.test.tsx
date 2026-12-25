import {renderToStaticMarkup} from "react-dom/server";
import {ColorBar, LiveColorBar} from "./ColorBar";
import {RangeStore} from "./rangeStore";

const gray = (fraction: number): string => `gray-${fraction.toFixed(2)}`

describe("the range store", () => {
    it("holds the last range reported, and tells its listeners until they unsubscribe", () => {
        const store = new RangeStore()
        expect(store.current()).toBeUndefined()

        const heard: Array<[number, number]> = []
        const unsubscribe = store.subscribe(range => heard.push(range))
        // (handed over on its own, as it is to the plot's `onValueRangeChange`)
        const {report} = store
        report([0, 5])
        report([0, 7])
        unsubscribe()
        report([0, 9])

        expect(heard).toEqual([[0, 5], [0, 7]])
        expect(store.current()).toEqual([0, 9])
    })
})

describe("the color bar", () => {
    it("shows the range's ends, with the label after the top, and the colors from low to high", () => {
        const html = renderToStaticMarkup(<ColorBar colorInterpolator={gray} range={[0, 45]} label="Hz"/>)
        expect(html).toMatch(/>0<\/span>.*<svg.*>45<\/span> Hz<\/span>/)
        expect(html.indexOf('gray-0.00')).toBeGreaterThan(-1)
        expect(html.indexOf('gray-1.00')).toBeGreaterThan(html.indexOf('gray-0.00'))
    })

    it("fills the bar with its own gradient, when there's more than one", () => {
        const html = renderToStaticMarkup(<>
            <ColorBar colorInterpolator={gray} range={[0, 1]}/>
            <ColorBar colorInterpolator={gray} range={[0, 1]}/>
        </>)
        const gradients = Array.from(html.matchAll(/<linearGradient id="([^"]+)"/g), match => match[1])
        const fills = Array.from(html.matchAll(/fill="url\(#([^)]+)\)"/g), match => match[1])
        expect(new Set(gradients).size).toBe(2)
        expect(fills).toEqual(gradients)
    })

    it("formats the ends", () => {
        const html = renderToStaticMarkup(
            <ColorBar colorInterpolator={gray} range={[-1, 1]} formatter={value => `${value.toFixed(1)}x`}/>
        )
        expect(html).toContain('-1.0x')
        expect(html).toContain('>1.0x<')
    })

    it("formats the ends with a format string, padded to its width", () => {
        const html = renderToStaticMarkup(
            <ColorBar colorInterpolator={gray} range={[-0.5, 12.345]} format="6.2f" label="Hz"/>
        )
        // (d3 uses a real minus sign)
        expect(html).toContain('> \u22120.50<')
        expect(html).toContain('> 12.35</span> Hz<')
        // (without this, the browser would drop the padding)
        expect(html.match(/white-space:pre/g)).toHaveLength(2)
    })

    it("prefers the formatter to the format string", () => {
        const html = renderToStaticMarkup(
            <ColorBar colorInterpolator={gray} range={[0, 1]} format=".3f" formatter={value => `v${value}`}/>
        )
        expect(html).toContain('>v1<')
        expect(html).not.toContain('1.000')
    })

    it("shows the values, but not the label, in a fixed-width font only when asked to", () => {
        const fontsIn = (fixedWidthFont?: boolean): number => (renderToStaticMarkup(
            <ColorBar colorInterpolator={gray} range={[0, 1]} label="Hz" fixedWidthFont={fixedWidthFont}/>
        ).match(/font-family:[^;"]*monospace/g) ?? []).length
        expect(fontsIn()).toBe(0)
        expect(fontsIn(true)).toBe(2)
    })

    it("shows the colors in steps when given their number", () => {
        const html = renderToStaticMarkup(<ColorBar colorInterpolator={gray} range={[0, 1]} colorLevels={5}/>)
        expect(html.match(/crispEdges/g)).toHaveLength(5)
        expect(html).toContain(`fill="${gray(0.25)}"`)
    })

    it("has a key for the cells without a value only when it's given a label", () => {
        expect(renderToStaticMarkup(<ColorBar colorInterpolator={gray} range={[0, 1]}/>)).not.toContain('<line ')
        const html = renderToStaticMarkup(
            <ColorBar colorInterpolator={gray} range={[0, 1]} emptyLabel="no data" emptyCellColor="tomato"/>
        )
        expect(html).toContain('no data')
        expect(html).toContain('stroke="tomato"')
    })

    it("shows nothing, when live, until a range is reported, and then the reported range", () => {
        const store = new RangeStore()
        const bar = <LiveColorBar colorInterpolator={gray} store={store} label="Hz"/>
        expect(renderToStaticMarkup(bar)).toBe('')
        store.report([0, 12])
        expect(renderToStaticMarkup(bar)).toContain('12</span> Hz')
    })
})
