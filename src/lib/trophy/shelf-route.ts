// The trophy touches down as Laura jumps. Give her time to celebrate
// before removing the scene or starting the next queued reveal.
export const SHELF_FLIGHT_MS = 1540;
export const SHELF_CHEER_MS = 1240;

// Distances are in shelf-local pixels. The outstretched fingertip is 37%
// of Laura's height from her center. Keep her on the roomier side of the cup.
export function shelfRoute(width: number, center: number, tile: number, ledge: number, cup: number,
  previous?: number, celebration = false) {
  const height = Math.min(ledge * .96, tile * .76, 182);
  const facing = center >= width / 2 ? 1 : -1;
  const offset = Math.min(tile * .5, cup * .37 + height * .37, width / 2 - height * .28);
  const end = center - facing * offset;
  const margin = height * .36;
  const start = Math.max(margin, Math.min(width - margin,
    previous ?? end - facing * height * (celebration ? 1.1 : 2.35)));
  const distance = Math.abs(end - start);
  const steps = distance < height * .2 ? 0 : Math.max(1, Math.round(distance / (height * .49)));
  const duration = celebration ? Math.min(steps * 375, 820) : Math.min(steps * 225, 1340);
  return { height, facing, start, end, steps, duration };
}
