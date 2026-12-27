/** The placement board: pointy-top hexes, 8m across, one squad each. */
export const COLS = 12;
export const ROWS = 5;
export const HEX_WIDTH = 8;
export const HEX_RADIUS = HEX_WIDTH / Math.sqrt(3);
const ROW_STEP = HEX_RADIUS * 1.5;
const FRONT = 14;

/** Centre of a hex in battlefield coordinates. Row 0 is nearest the enemy; team 1 is rotated half a turn. */
export function hexCentre(team: number, col: number, row: number): { x: number; y: number } {
  const x = (col - (COLS - 1) / 2) * HEX_WIDTH + (row % 2 ? HEX_WIDTH / 4 : -HEX_WIDTH / 4);
  const y = -(FRONT + row * ROW_STEP);
  return team === 0 ? { x, y } : { x: -x, y: -y };
}

/** The hex of a team's side containing a point, or null. */
export function hexAt(team: number, x: number, y: number): { col: number; row: number } | null {
  let best: { col: number; row: number } | null = null, bestD = HEX_RADIUS * HEX_RADIUS;
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
    const c = hexCentre(team, col, row);
    const d = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d < bestD) { bestD = d; best = { col, row }; }
  }
  return best;
}
