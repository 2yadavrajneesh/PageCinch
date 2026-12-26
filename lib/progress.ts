/**
 * Turns page reports into one bar that only moves forward, even when the number of tries changes,
 * and estimates the time left from how fast the bar has moved so far.
 */
export function progressTracker(now = () => performance.now()) {
  let pass = 0;
  let from = 0; // where the current try starts on the bar
  let value = 0;
  let first: { at: number; value: number } | undefined;

  return (attempt: number, page: number, total: number, left: number) => {
    if (attempt !== pass) {
      pass = attempt;
      from = Math.min(value, 0.9);
    }
    if (total) value = Math.max(value, from + ((0.99 - from) * Math.min(page / total, 1)) / left);
    if (page && !first) first = { at: now(), value };

    let secondsLeft: number | undefined;
    if (first) {
      const spent = (now() - first.at) / 1000;
      const moved = value - first.value;
      // Too little to go on in the first moments.
      if (spent >= 2 && moved >= 0.03) secondsLeft = (spent / moved) * (1 - value);
    }
    return { progress: value, secondsLeft };
  };
}
