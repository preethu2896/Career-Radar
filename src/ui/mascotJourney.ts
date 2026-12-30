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

export function backingHeight(
  cssHeight: number,
  dpr: number,
  sourceHeight: number,
) {
  return Math.min(sourceHeight, Math.ceil(cssHeight * dpr));
}
export function gazeAt(dx: number, dy: number, height: number, glide: boolean) {
  const limit = glide ? 0.78 : 0.92;
  const range = height * (glide ? 0.66 : 0.98);
  return {
    x: Math.max(-limit, Math.min(limit, dx / range)),
    y: Math.max(-0.85, Math.min(0.85, dy / range)),
  };
}
export function motionWork(
  hero: boolean,
  group: boolean,
  still: boolean,
  hidden: boolean,
) {
  return { hero: hero && !still && !hidden, group: group && !still && !hidden };
}
