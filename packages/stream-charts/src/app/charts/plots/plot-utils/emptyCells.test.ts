import {drawEmptyCells, hatchLines} from "./emptyCells";

describe('hatchLines', () => {
    it('covers the area, from its top-left to its bottom-right corner', () => {
        expect(hatchLines([0, 0, 10, 10], 10)).toEqual([[-10, 10, 0, 0], [0, 10, 10, 0], [10, 10, 20, 0]])
    })

    it('joins up with the lines of neighboring areas', () => {
        const sums = (lines: ReturnType<typeof hatchLines>) => lines.map(([x, y]) => x + y)
        const whole = sums(hatchLines([0, 0, 40, 9], 6))
        expect(whole).toEqual(expect.arrayContaining(sums(hatchLines([13, 0, 27, 9], 6))))
    })

    it('has no lines for an area without a size', () => {
        expect(hatchLines([0, 0, 0, 10], 6)).toEqual([])
    })
})

describe('drawEmptyCells', () => {
    const contextOf = () => ({
        save: jest.fn(), restore: jest.fn(), beginPath: jest.fn(), rect: jest.fn(), clip: jest.fn(),
        fillRect: jest.fn(), moveTo: jest.fn(), lineTo: jest.fn(), stroke: jest.fn(), globalAlpha: 1,
    })

    it('hatches only the given areas', () => {
        const context = contextOf()
        drawEmptyCells(context as unknown as CanvasRenderingContext2D, [[0, 0, 50, 10], [0, 20, 50, 10]], 'gray')
        expect(context.rect.mock.calls).toEqual([[0, 0, 50, 10], [0, 20, 50, 10]])
        expect(context.clip).toHaveBeenCalledTimes(1)
        expect(context.fillRect).toHaveBeenCalledWith(0, 0, 50, 30)
        expect(context.stroke).toHaveBeenCalledTimes(1)
    })

    it('draws nothing without areas, or when the color is transparent', () => {
        const context = contextOf()
        drawEmptyCells(context as unknown as CanvasRenderingContext2D, [], 'gray')
        drawEmptyCells(context as unknown as CanvasRenderingContext2D, [[0, 0, 5, 5]], 'transparent')
        expect(context.fillRect).not.toHaveBeenCalled()
    })
})
