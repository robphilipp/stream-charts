import {useEffect, useRef} from "react";
import type {Optional} from "result-fn";
import type {BaseAxis, ContinuousNumericAxis} from "../../axes/axes";
import type {BaseAxisRange} from "../../axes/BaseAxisRange";
import {ContinuousAxisRange} from "../../axes/ContinuousAxisRange";
import {autoScaledDomainAt, isInTransit, markInTransit, noTightening, type Tightening} from "../../axes/autoScale";

/**
 * What a plot needs from its chart's axes to auto-scale its y-axes (see `ContinuousAxis`'s
 * `autoScale` prop)
 */
export type AutoScaleAxes = {
    /**
     * The plot's y-axes, by their IDs
     */
    yAxes: Map<string, BaseAxis>
    /**
     * The (current and original) range of the specified axis
     */
    axisRangeFor: (axisId: string) => Optional<BaseAxisRange>
    /**
     * Updates the specified axes' ranges (which updates the axes)
     */
    updateAxisRanges: (ranges: Map<string, ContinuousAxisRange>) => void
}

/**
 * The axis' range, updated to the specified domain (or a new range for it, when the axis has none)
 * @param axisId The axis' ID
 * @param domain The domain
 * @param axisRangeFor The (current and original) range of the specified axis
 * @return The updated range
 */
function rangeFor(
    axisId: string,
    [min, max]: [min: number, max: number],
    axisRangeFor: AutoScaleAxes['axisRangeFor']
): ContinuousAxisRange {
    return axisRangeFor(axisId)
        .map(range => range.update(min, max) as ContinuousAxisRange)
        .getOrElse(ContinuousAxisRange.from(min, max))
}

// how far along each axis' tightening is (for the axes that tighten)
const tighteningOf = new WeakMap<BaseAxis, Tightening>()

/**
 * Fits the auto-scaling y-axes to the specified extents of the data plotted against them (within
 * their limits, and with their padding): grows them at once, and, when they're set to, tightens
 * them again, a step each time this is called (see `autoScaledDomainAt`). Meant to be called from a
 * draw function registered to run before the axes draw (they're at z-index 0), so that the axes
 * and the data are drawn with the new domain in the same frame. (Changing an axis requests another
 * redraw, so a tightening axis keeps moving until it's there, even when there's no new data.)
 * @param extents The extent of the (visible) data plotted against each y-axis, by axis ID
 * @param axes The plot's y-axes, and their ranges
 * @param running Whether the data is streaming. The axes only tighten while it is, so that they
 * hold still when the chart is paused.
 * @param [time=performance.now()] The current time (in milliseconds)
 */
export function fitAutoScaledYAxes(
    extents: Map<string, [min: number, max: number]>,
    axes: AutoScaleAxes,
    running: boolean,
    time: number = performance.now()
): void {
    const {yAxes, axisRangeFor, updateAxisRanges} = axes
    const updates = new Map<string, ContinuousAxisRange>()
    yAxes.forEach((baseAxis, axisId) => {
        const axis = baseAxis as ContinuousNumericAxis
        if (axis.autoScale === undefined) return
        const [currentMin, currentMax] = axis.scale.domain()
        const settings = running ? axis.autoScale : {...axis.autoScale, tightenDelay: undefined}
        const {domain: [min, max], tightening} = autoScaledDomainAt(
            [currentMin, currentMax], extents.get(axisId), settings, axis.scale,
            tighteningOf.get(axis) ?? noTightening(time), time
        )
        tighteningOf.set(axis, tightening)

        // an axis that was on its way, and stops, is updated even when it doesn't move any further,
        // so that where it ended up is reported (and growing is always reported)
        const wasInTransit = isInTransit(axis)
        const grew = min < currentMin || max > currentMax
        const inTransit = !grew && (tightening.min.easing || tightening.max.easing)
        markInTransit(axis, inTransit)
        if (min !== currentMin || max !== currentMax || (wasInTransit && !inTransit)) {
            updates.set(axisId, rangeFor(axisId, [min, max], axisRangeFor))
        }
    })
    if (updates.size > 0) updateAxisRanges(updates)
}

/**
 * New data, new scale: when the plot's data source is replaced (e.g. on a reset, or a change to
 * the number of series), restarts the auto-scaling y-axes from their starts (and they then grow
 * to fit the new data). Only on a *change* of data source -- not when the plot mounts with its
 * data source, which would throw away an axis' kept growth (see `ContinuousAxis`'s
 * `autoScaledDomain`). The axes are read through a ref, so that this only acts when the data
 * source changes -- not, say, when an axis is added.
 * @param dataSource The plot's data source
 * @param axes The plot's y-axes, and their ranges
 */
export function useAutoScaleRestart(dataSource: unknown, axes: AutoScaleAxes): void {
    const axesRef = useRef(axes)
    useEffect(() => {
        axesRef.current = axes
    })

    const dataSourceRef = useRef(dataSource)
    useEffect(
        () => {
            if (dataSourceRef.current === dataSource) return
            dataSourceRef.current = dataSource

            const {yAxes, axisRangeFor, updateAxisRanges} = axesRef.current
            const updates = new Map<string, ContinuousAxisRange>()
            yAxes.forEach((axis, axisId) => {
                const {autoScale} = axis as ContinuousNumericAxis
                if (autoScale === undefined) return
                tighteningOf.delete(axis)
                markInTransit(axis, false)
                updates.set(axisId, rangeFor(axisId, autoScale.domain, axisRangeFor))
            })
            if (updates.size > 0) updateAxisRanges(updates)
        },
        [dataSource]
    )
}
