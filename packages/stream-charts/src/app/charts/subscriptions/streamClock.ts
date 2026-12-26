/**
 * The clock of a stream: tells how much of the stream's time has passed, so that a chart's cadence can
 * follow a stream that doesn't run in real time (e.g. a simulation that takes 8 seconds to simulate 1). See
 * the `clock` property of the `<Chart>`, and {@link scaledClock} for a clock that runs at a set speed.
 *
 * Only the *differences* between the clock's readings count, so it can start at any time: where the stream
 * is comes from the data. While its readings go backward, or aren't finite, the time axes hold still.
 * @param realTime The moment to give the stream's time for, in real time (ms, as from
 * `performance.now()`): the time of the animation frame that's about to be drawn. A clock that reads the
 * stream's time from somewhere else (such as the simulator itself) can ignore it.
 * @return The stream's time (ms)
 */
export type StreamClock = (realTime: number) => number

/**
 * A {@link StreamClock} that runs at a set speed, relative to real time (see {@link scaledClock})
 */
export interface ScaledClock extends StreamClock {
    /**
     * Changes the clock's speed from now on. The clock carries on from its current time, so this is safe
     * while the chart is running.
     * @param rate The new speed: the stream time (ms) that passes in each ms of real time (0 stops the clock)
     * @throws RangeError When the rate is negative, or isn't a finite number
     */
    setRate: (rate: number) => void
}

/**
 * Creates a clock for a stream that runs slower or faster than real time
 * @param rate The speed: the stream time (ms) that passes in each ms of real time. For example, `1 / 8` for
 * a simulation that takes 8 seconds to simulate 1, and 2 for one that runs twice as fast as real time. (0
 * stops the clock.)
 * @return The clock, whose speed can be changed with its `setRate`
 * @throws RangeError When the rate is negative, or isn't a finite number
 */
export function scaledClock(rate: number): ScaledClock {
    let currentRate = validRate(rate)
    // the last moment the rate changed, in both times
    let realStart = performance.now()
    let streamStart = 0

    const clock = (realTime: number): number => streamStart + (realTime - realStart) * currentRate
    return Object.assign(clock, {
        setRate: (newRate: number): void => {
            const nextRate = validRate(newRate)
            const now = performance.now()
            streamStart = clock(now)
            realStart = now
            currentRate = nextRate
        }
    })
}

/**
 * @param rate A clock's speed
 * @return The rate
 * @throws RangeError When the rate is negative, or isn't a finite number
 */
function validRate(rate: number): number {
    if (!Number.isFinite(rate) || rate < 0) {
        throw new RangeError(`A clock's rate must be a finite number, and at least 0; rate: ${rate}`)
    }
    return rate
}

/**
 * The clock of a stream that runs in real time (the default)
 * @param realTime The real time (ms)
 * @return The same time
 */
export const realTimeClock: StreamClock = realTime => realTime
