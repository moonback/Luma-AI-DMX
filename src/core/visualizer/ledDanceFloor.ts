import type { LedDanceFloor, LedDanceFloorTile } from '../model/ledDanceFloor';
import { ledDanceFloorSchema } from '../model/ledDanceFloor';
import { MAX_UNIVERSES } from '../model/primitives';

export interface OccupiedDmxRange {
  universe: number;
  address: number;
  channels: number;
  label?: string;
}

export interface DmxPatchIssue {
  tileId: string;
  reason: string;
}

export interface LedDanceFloorPatchResult {
  tiles: LedDanceFloorTile[];
  issues: DmxPatchIssue[];
  patched: number;
}

/** Builds a row-major square-tile grid. Tiles start unpatched and remain safe until explicitly assigned. */
export function createLedDanceFloorGrid(
  rows: number,
  columns: number,
  createId: (row: number, column: number) => string,
): LedDanceFloorTile[] {
  if (!Number.isInteger(rows) || rows < 1 || rows > 64) throw new RangeError('rows doit être compris entre 1 et 64');
  if (!Number.isInteger(columns) || columns < 1 || columns > 64) throw new RangeError('columns doit être compris entre 1 et 64');
  const tiles: LedDanceFloorTile[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      tiles.push({ id: createId(row, column), row, column, enabled: true, universe: null, address: null });
    }
  }
  return tiles;
}

/**
 * Assigns four contiguous RGBW channels per tile, row-major. A tile never straddles universes.
 * Existing fixture ranges and previously assigned floor tiles are treated as occupied.
 */
export function autoPatchLedDanceFloor(
  floor: LedDanceFloor,
  startUniverse: number,
  startAddress: number,
  occupied: readonly OccupiedDmxRange[] = [],
): LedDanceFloorPatchResult {
  if (!Number.isInteger(startUniverse) || startUniverse < 1 || startUniverse > MAX_UNIVERSES) {
    throw new RangeError(`Univers DMX invalide : 1..${MAX_UNIVERSES}`);
  }
  if (!Number.isInteger(startAddress) || startAddress < 1 || startAddress > 509) {
    throw new RangeError('Adresse de départ invalide : 1..509 (4 canaux RGBW contigus)');
  }

  const used = new Set<string>();
  for (const range of occupied) {
    if (!Number.isInteger(range.universe) || range.universe < 1 || range.universe > MAX_UNIVERSES ||
        !Number.isInteger(range.address) || range.address < 1 || range.address > 512 ||
        !Number.isInteger(range.channels) || range.channels < 1 || range.address + range.channels - 1 > 512) {
      throw new RangeError(`Plage DMX existante invalide${range.label ? ` : ${range.label}` : ''}`);
    }
    for (let offset = 0; offset < range.channels; offset++) used.add(`${range.universe}:${range.address + offset}`);
  }

  let universe = startUniverse;
  let address = startAddress;
  const issues: DmxPatchIssue[] = [];
  let patched = 0;
  const tiles = floor.tiles.map((tile) => {
    if (!tile.enabled) return { ...tile, universe: null, address: null };
    while (universe <= MAX_UNIVERSES) {
      if (address > 509) { universe++; address = 1; continue; }
      const slots = [0, 1, 2, 3].map((offset) => `${universe}:${address + offset}`);
      if (slots.every((slot) => !used.has(slot))) {
        slots.forEach((slot) => used.add(slot));
        const assigned = { ...tile, universe, address };
        address += 4;
        patched++;
        return assigned;
      }
      address += 4;
    }
    issues.push({ tileId: tile.id, reason: 'Plus de canaux DMX disponibles dans les 64 univers' });
    return { ...tile, universe: null, address: null };
  });
  return { tiles, issues, patched };
}

/** Validates the full floor and its patch without mutating the caller's project. */
export function validateLedDanceFloorPatch(floor: LedDanceFloor, occupied: readonly OccupiedDmxRange[] = []): string[] {
  const parsed = ledDanceFloorSchema.safeParse(floor);
  if (!parsed.success) return parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  const used = new Set<string>();
  for (const range of occupied) {
    if (!Number.isInteger(range.universe) || !Number.isInteger(range.address) || !Number.isInteger(range.channels) ||
        range.universe < 1 || range.universe > MAX_UNIVERSES || range.address < 1 ||
        range.channels < 1 || range.address + range.channels - 1 > 512) return ['Une plage DMX existante est invalide'];
    for (let offset = 0; offset < range.channels; offset++) used.add(`${range.universe}:${range.address + offset}`);
  }
  const errors: string[] = [];
  for (const tile of floor.tiles) {
    if (!tile.enabled || tile.universe === null || tile.address === null) continue;
    for (let offset = 0; offset < 4; offset++) {
      const key = `${tile.universe}:${tile.address + offset}`;
      if (used.has(key)) errors.push(`Conflit DMX sur ${key} (dalle ${tile.id})`);
      used.add(key);
    }
  }
  return errors;
}
