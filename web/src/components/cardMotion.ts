const FLICK_SPEED = 0.4; // px per ms
const FLICK_DISTANCE = 12;
const DRAG_DISTANCE = 70;

/** Decides if the card ends open after a drag. `dy` and `velocity` are positive downwards. */
export function endsOpen(wasOpen: boolean, dy: number, velocity: number): boolean {
  if (Math.abs(velocity) > FLICK_SPEED && Math.abs(dy) > FLICK_DISTANCE) return velocity < 0;
  if (Math.abs(dy) > DRAG_DISTANCE) return dy < 0;
  return wasOpen;
}

/** Makes the card resist when it is pulled past its open or closed position. */
export function resist(offset: number, max: number): number {
  if (offset < 0) return offset * 0.2;
  if (offset > max) return max + (offset - max) * 0.2;
  return offset;
}
