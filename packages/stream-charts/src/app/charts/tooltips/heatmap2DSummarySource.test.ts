import {sourceOf} from "./heatmap2DSummary";

describe('where a cell\'s value is from', () => {
    it('is its number of points, or the cells around it', () => {
        expect(sourceOf({count: 1})).toBe('1 point')
        expect(sourceOf({count: 1200})).toBe('1,200 points')
        expect(sourceOf({count: 0, interpolated: true})).toBe('no data (interpolated)')
    })

    it('tells of the points of a cell that has no value of its own', () => {
        expect(sourceOf({count: 1, interpolated: true})).toBe('1 point (interpolated)')
    })
})
