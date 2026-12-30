// All distances are relative to the top of the hero, in CSS pixels.
export function journeyProgress(
  scroll: number,
  height: number,
  centers: number[],
  index: number,
) {
  const end = centers[index]! - height * 0.59;
  const start =
    index === 0 ? height * 0.09 : centers[index - 1]! - height * 0.59;
  const t = Math.min(
    1,
    Math.max(0, (scroll - start) / Math.max(1, end - start)),
  );
  return t * t * (3 - 2 * t);
}

// Leave Apply fully settled before the three paths converge.
export function reunionProgress(
  scroll: number,
  start: number,
  end: number,
  index: number,
) {
  const t = Math.max(
    0,
    Math.min(1, (scroll - start) / Math.max(1, end - start)),
  );
  const local = Math.max(0, Math.min(1, (t - (2 - index) * 0.075) / 0.85));
  return local * local * (3 - 2 * local);
}
