/**
 * The speeds of the scatter example's simulation, relative to real time: the simulated time that passes in
 * each ms of real time, by its name in the drop-down
 */
export const SPEEDS = new Map<string, number>([
    ['1/8', 1 / 8],
    ['1/2', 1 / 2],
    ['1', 1],
    ['2', 2],
])

/** The default speed: real time */
export const REAL_TIME_SPEED = '1'
