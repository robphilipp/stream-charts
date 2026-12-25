/**
 * Something to report a range to and listen to: hand `report` to the plot's `onValueRangeChange`,
 * and the store to a {@link LiveColorBar}, so only the bar redraws as the range changes (and not
 * the chart that holds the plot).
 */
export class RangeStore {
    private range: [number, number] | undefined
    private readonly listeners = new Set<(range: [number, number]) => void>()

    /** Reports a new range (a stable function, so it can go straight to `onValueRangeChange`) */
    readonly report = (range: [number, number]): void => {
        this.range = range
        this.listeners.forEach(listener => listener(range))
    }

    /** The last range reported */
    current(): [number, number] | undefined {
        return this.range
    }

    /** Calls the listener with each range reported; returns the function that stops it */
    subscribe(listener: (range: [number, number]) => void): () => void {
        this.listeners.add(listener)
        return () => this.listeners.delete(listener)
    }
}
