import {type DatumError, datumOf, emptyDatum, errorBoundsOf, timeSeriesFromTuples} from "./timeSeries";

describe('datumOf', () => {
    it('should build a Datum from a (time, value) pair', () => {
        expect(datumOf(5, 10)).toEqual({x: 5, y: 10});
    });

    it('should hold the error, only when there is one', () => {
        expect(datumOf(5, 10, 2)).toEqual({x: 5, y: 10, error: 2});
        expect('error' in datumOf(5, 10)).toBe(false);
    });
});

describe('errorBoundsOf', () => {
    const boundsFor = (error?: DatumError) => errorBoundsOf(datumOf(5, 10, error));

    it('should give the bounds for each of the forms of error', () => {
        expect(boundsFor(2)).toEqual([8, 12]);
        expect(boundsFor(0)).toEqual([10, 10]);
        expect(boundsFor({minus: 1, plus: 3})).toEqual([9, 13]);
        expect(boundsFor({lower: 9, upper: 14})).toEqual([9, 14]);
        // (e.g. a mean outside of the quartiles)
        expect(boundsFor({lower: -20, upper: -10})).toEqual([-20, -10]);
    });

    it('should give nothing without a valid error', () => {
        expect(boundsFor()).toBeUndefined();
        expect(errorBoundsOf({x: 5, y: 10, error: null as unknown as DatumError})).toBeUndefined();
        [-1, NaN, Infinity].forEach(bad => {
            expect(boundsFor(bad)).toBeUndefined();
            expect(boundsFor({minus: bad, plus: 1})).toBeUndefined();
            expect(boundsFor({minus: 1, plus: bad})).toBeUndefined();
        });
        expect(boundsFor({lower: 12, upper: 9})).toBeUndefined();
        expect(boundsFor({lower: NaN, upper: 9})).toBeUndefined();
        expect(boundsFor({lower: 9, upper: Infinity})).toBeUndefined();
    });
});

describe('emptyDatum', () => {
    it('should return a datum with both x and y as NaN', () => {
        const datum = emptyDatum();
        expect(datum.x).toBeNaN();
        expect(datum.y).toBeNaN();
    });
});

describe('timeSeriesFromTuples', () => {
    it('should build a series from an array of (x, y) tuples', () => {
        const series = timeSeriesFromTuples('s1', [[0, 10], [1, 20], [2, 30]]);
        expect(series.name).toBe('s1');
        expect(series.length()).toBe(3);
        expect(series.last().getOrElse(emptyDatum())).toEqual({x: 2, y: 30});
    });

    it('should take the errors of the points that have one', () => {
        const series = timeSeriesFromTuples('s1', [[0, 10], [1, 20, 2], [2, 30, {lower: 28, upper: 33}]]);
        expect(Array.from(series.data)).toEqual([{x: 0, y: 10}, {x: 1, y: 20, error: 2}, {x: 2, y: 30, error: {lower: 28, upper: 33}}]);
    });

    it('should default to an empty series when no data is given', () => {
        const series = timeSeriesFromTuples('s1');
        expect(series.isEmpty()).toBe(true);
    });
});
