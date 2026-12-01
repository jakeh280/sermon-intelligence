// The persistent limiter enforces the hourly analysis allowance. This cheap
// filter only stops rapid bursts, so service failures cannot exhaust an hour.
export const BURST_WINDOW_MS = 60 * 1000;
export const BURST_MAX_REQUESTS = 60;
