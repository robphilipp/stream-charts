import {lab} from "d3";
import {darkTheme, lightTheme} from "../../ui/Themes";
import {COLOR_SCALES, defaultColorScaleFor} from "./colorScales";

const lightnessAt = (theme: typeof lightTheme, fraction: number): number =>
    lab(COLOR_SCALES[defaultColorScaleFor(theme)][1](fraction)).l

describe('the heatmap color scales', () => {
    it('start with white in the light theme, and with nearly black in the dark theme', () => {
        expect(lightnessAt(lightTheme, 0)).toBeCloseTo(100, 0)
        expect(lightnessAt(darkTheme, 0)).toBeLessThan(2)
    })

    it('get steadily darker with the value in the light theme, so that higher values stand out more', () => {
        const lightness = Array.from({length: 65}, (_, i) => lightnessAt(lightTheme, i / 64))
        lightness.slice(1).forEach((value, i) => expect(value).toBeLessThan(lightness[i]))
        expect(lightness[64]).toBeLessThan(20)
    })
})
