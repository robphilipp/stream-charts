import {scaledClock, type ScaledClock} from "stream-charts";
import {REAL_TIME_SPEED, SPEEDS} from "../../options/speeds.ts";

/**
 * The part of a chart's store that holds the clock of its simulation. The data generator and the chart
 * share the clock, so that the chart's cadence keeps to the speed at which the data's time passes.
 */
export type ClockSlice = {
    /** The simulation's clock */
    clock: ScaledClock
    /** The clock's speed, relative to real time (its name in `SPEEDS`) */
    speed: string
    /**
     * Changes the clock's speed (the clock carries on from its current time, so this is safe while running)
     * @param speed The new speed's name
     */
    setSpeed: (speed: string) => void
}

/**
 * @return A simulation's clock, which starts out in real time
 */
export const createClock = (): ScaledClock => scaledClock(SPEEDS.get(REAL_TIME_SPEED) ?? 1)

/**
 * Creates the clock slice of a store
 * @param set The store's `set` function
 * @param clock The clock, which the store's data generator uses, too (see {@link createClock})
 * @return The clock slice
 */
export function clockSlice(set: (partial: Partial<ClockSlice>) => void, clock: ScaledClock): ClockSlice {
    return {
        clock,
        speed: REAL_TIME_SPEED,
        setSpeed: (speed: string): void => {
            clock.setRate(SPEEDS.get(speed) ?? 1)
            set({speed})
        },
    }
}
