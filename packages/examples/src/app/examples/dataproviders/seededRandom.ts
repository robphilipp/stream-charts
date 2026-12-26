/*
    For tests: replaces `Math.random` with a generator that starts from a fixed seed, so that a test of random
    data gets the same data on every run. It takes effect on import, so import it before the modules that
    make random data as they load (d3's random numbers use `Math.random`, too). Jest runs each test file with
    its own `Math`, so this only affects the file that imports it.
 */
const SEED = 20_261_226

let state = SEED

// (the "mulberry32" generator)
Math.random = (): number => {
    state = (state + 0x6D2B79F5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
}

export {}
