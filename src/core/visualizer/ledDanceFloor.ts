import type { LedDanceFloor, LedDanceFloorTile } from '../model/ledDanceFloor';
import { ledDanceFloorSchema } from '../model/ledDanceFloor';
import { MAX_UNIVERSES } from '../model/primitives';
import { profileSchema, type Fixture, type FixtureProfile } from '../model/schemas';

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


/** Internal generic profile: one independently controllable RGBW pixel per square tile. */
export const LED_DANCE_FLOOR_RGBW_PROFILE: FixtureProfile = profileSchema.parse({
  id: 'luma-led-floor-rgbw-4ch',
  name: 'Dalle LED RGBW générique (4 canaux)',
  manufacturer: 'Générique',
  type: 'other',
  fictional: false,
  physical: { panRange: 0, tiltRange: 0, beamAngle: 90, dimensions: { width: 0.5, height: 0.08, depth: 0.5 } },
  modes: [{
    name: 'RGBW 4ch',
    channels: [
      { name: 'Rouge', attribute: 'red' },
      { name: 'Vert', attribute: 'green' },
      { name: 'Bleu', attribute: 'blue' },
      { name: 'Blanc', attribute: 'white' },
    ],
  }],
});

/**
 * Projects independently patched tiles into ordinary fixtures so ProjectIndex, Engine, effects,
 * blackout and the existing Art-Net/sACN/USB outputs remain the sole DMX path.
 * Unpatched tiles are intentionally omitted from the engine patch.
 */
export function ledDanceFloorFixtures(floor: LedDanceFloor): Fixture[] {
  const radians = (floor.rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return floor.tiles
    .filter((tile) => tile.enabled && tile.universe !== null && tile.address !== null)
    .map((tile) => {
      const localX = (tile.column - (floor.columns - 1) / 2) * (floor.tileWidth + floor.gap);
      const localY = ((floor.rows - 1) / 2 - tile.row) * (floor.tileDepth + floor.gap);
      const x = floor.position.x + localX * cos - localY * sin;
      const y = floor.position.y + localX * sin + localY * cos;
      return {
        id: tile.id,
        name: `${floor.name} ${tile.row + 1}-${tile.column + 1}`,
        profileId: LED_DANCE_FLOOR_RGBW_PROFILE.id,
        mode: 'RGBW 4ch',
        universe: tile.universe!,
        address: tile.address!,
        tags: ['led-dance-floor', floor.id],
        position: { x, y },
        rotation: floor.rotation,
        height: 0,
        mount: 'floor' as const,
        notes: '',
      };
    });
}

/** Replace only generated floor fixtures, retaining every conventional fixture in the existing patch. */
export function mergeLedDanceFloorFixtures(existing: readonly Fixture[], floors: readonly LedDanceFloor[]): Fixture[] {
  const generated = floors.flatMap(ledDanceFloorFixtures);
  const generatedIds = new Set(generated.map((fixture) => fixture.id));
  const ordinary = existing.filter((fixture) => !fixture.tags.includes('led-dance-floor') && !generatedIds.has(fixture.id));
  const ids = new Set<string>();
  for (const fixture of [...ordinary, ...generated]) {
    if (ids.has(fixture.id)) throw new Error(`Identifiant de fixture dupliqué : ${fixture.id}`);
    ids.add(fixture.id);
  }
  return [...ordinary, ...generated];
}

/** Ensures the internal generic RGBW profile is available to ProjectIndex without replacing user profiles. */
export function mergeLedDanceFloorProfile(profiles: readonly FixtureProfile[]): FixtureProfile[] {
  const existing = profiles.find((profile) => profile.id === LED_DANCE_FLOOR_RGBW_PROFILE.id);
  if (existing && JSON.stringify(existing) !== JSON.stringify(LED_DANCE_FLOOR_RGBW_PROFILE)) {
    throw new Error(`L'identifiant de profil réservé ${LED_DANCE_FLOOR_RGBW_PROFILE.id} est déjà utilisé`);
  }
  return existing ? [...profiles] : [...profiles, LED_DANCE_FLOOR_RGBW_PROFILE];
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

/** Resize a floor while preserving tile IDs, enabled state and patch data in retained cells. */
export function resizeLedDanceFloor(
  floor: LedDanceFloor,
  rows: number,
  columns: number,
  createId: (row: number, column: number) => string,
): LedDanceFloor {
  if (!Number.isInteger(rows) || rows < 1 || rows > 64 || !Number.isInteger(columns) || columns < 1 || columns > 64) {
    throw new RangeError('La grille doit contenir entre 1 et 64 rangées et colonnes');
  }
  const previous = new Map(floor.tiles.map((tile) => [`${tile.row}:${tile.column}`, tile]));
  const tiles = Array.from({ length: rows * columns }, (_, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    return previous.get(`${row}:${column}`) ?? {
      id: createId(row, column), row, column, enabled: true, universe: null, address: null,
    };
  });
  return { ...floor, rows, columns, tiles };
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
      address += 1;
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
