// Anatomical hotspot layout for the interactive Body Map.
// Coordinates are authored in a 300 (w) x 700 (h) local body space.
// Desktop composition offsets this into an 820x950 canvas with side callouts;
// mobile renders the same dots at a larger scale with no side labels.
//
// Dot positions are mapped to the anatomy.png image (864×1234 px)
// rendered with preserveAspectRatio="xMidYMid meet" in the SVG viewBox.

export type BodySide = 'L' | 'R';

export interface OrganPoint {
  id: string;
  side: BodySide;
  dx: number; // local x in the 300-wide body space
  dy: number; // local y in the 700-tall body space
}

// Order here also sets the top-to-bottom reading order of the desktop callouts.
// Coordinates mapped to anatomy.png organ positions.
export const ORGAN_POINTS: OrganPoint[] = [
  // Head
  { id: 'brain', side: 'L', dx: 150, dy: 46 },
  { id: 'eyes', side: 'R', dx: 179, dy: 86 },
  { id: 'ears', side: 'L', dx: 102, dy: 99 },
  { id: 'teeth', side: 'R', dx: 150, dy: 135 },

  // Chest
  { id: 'heart', side: 'L', dx: 175, dy: 330 },
  { id: 'lungs', side: 'R', dx: 235, dy: 300 },
  { id: 'muscles', side: 'R', dx: 35, dy: 200 },

  // Upper abdomen
  { id: 'stomach', side: 'R', dx: 220, dy: 430 },
  { id: 'liver', side: 'L', dx: 100, dy: 410 },
  { id: 'gallbladder', side: 'L', dx: 88, dy: 465 },
  { id: 'pancreas', side: 'L', dx: 120, dy: 490 },
  { id: 'spleen', side: 'R', dx: 255, dy: 435 },
  { id: 'skin', side: 'R', dx: 5, dy: 540 },
  { id: 'kidneys', side: 'L', dx: 70, dy: 730 },

  // Lower abdomen
  { id: 'small_intestine', side: 'L', dx: 150, dy: 600 },
  { id: 'large_intestine', side: 'R', dx: 150, dy: 513 },
  { id: 'bladder', side: 'L', dx: 150, dy: 800 },
  { id: 'reproductive', side: 'R', dx: 150, dy: 730 },

  // Body structure
  { id: 'bones', side: 'L', dx: 60, dy: 825 },

  // Anatomy image doesn't actually show hands/nails,
  // so use a peripheral body location as the representative anchor.
  { id: 'nails', side: 'R', dx: 250, dy: 825 },
];

// Desktop canvas constants
export const DESK_W = 820;
export const DESK_H = 950;
export const DESK_BODY_OFFSET_X = 260;
export const DESK_BODY_OFFSET_Y = 0;
export const DESK_TOP_PAD = 46;
export const DESK_ROW_H = 86;
export const DESK_CHIP_W = 176;
export const DESK_CHIP_H = 46;
export const DESK_SIDE_MARGIN = 24;

export function deskDot(o: OrganPoint) {
  return { x: o.dx + DESK_BODY_OFFSET_X, y: o.dy + DESK_BODY_OFFSET_Y };
}

export function deskChipLayout() {
  const left = ORGAN_POINTS.filter((o) => o.side === 'L');
  const right = ORGAN_POINTS.filter((o) => o.side === 'R');
  const rows = (items: OrganPoint[]) =>
    items.map((o, i) => ({ organ: o, cy: DESK_TOP_PAD + i * DESK_ROW_H + DESK_CHIP_H / 2 }));
  return { left: rows(left), right: rows(right) };
}

// Mobile canvas constants (dots-only diagram).
// anatomy.png (864×1234) renders in the 300×700 viewBox via
// preserveAspectRatio="xMidYMid meet" → 300×428 rendered, centered vertically.
// mobDot maps from the desktop body-space (300×700) into this mobile canvas.
export const MOB_W = 300;
export const MOB_H = 700;
export const MOB_BODY_OFFSET_X = 0;
export const MOB_BODY_OFFSET_Y = 0;

// Image rendering constants for coordinate mapping
const IMG_PX_W = 864;
const IMG_PX_H = 1234;
const DESK_IMG_RENDERED_W = DESK_H * (IMG_PX_W / IMG_PX_H); // ~665
const DESK_IMG_OFFSET_X = (DESK_W - DESK_IMG_RENDERED_W) / 2; // ~77
const MOB_IMG_RENDERED_H = MOB_W * (IMG_PX_H / IMG_PX_W); // ~428
const MOB_IMG_OFFSET_Y = (MOB_H - MOB_IMG_RENDERED_H) / 2; // ~136
const DESK_TO_MOB = MOB_W / DESK_IMG_RENDERED_W; // scale factor

export function mobDot(o: OrganPoint) {
  return {
    x: (o.dx + DESK_BODY_OFFSET_X - DESK_IMG_OFFSET_X) * DESK_TO_MOB,
    y: MOB_IMG_OFFSET_Y + o.dy * DESK_TO_MOB,
  };
}
