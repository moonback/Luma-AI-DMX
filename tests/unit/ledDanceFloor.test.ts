import { describe, expect, it } from 'vitest';
import { autoPatchLedDanceFloor, createLedDanceFloorGrid, ledDanceFloorFixtures, LED_DANCE_FLOOR_RGBW_PROFILE, mergeLedDanceFloorFixtures, mergeLedDanceFloorProfile, resizeLedDanceFloor, validateLedDanceFloorPatch } from '../../src/core/visualizer/ledDanceFloor';

const floor = (rows = 2, columns = 2) => ({
  id: 'floor_main', name: 'Piste principale', rows, columns, tileWidth: 0.5, tileDepth: 0.5, gap: 0.005,
  position: { x: 0, y: 0 }, rotation: 0,
  tiles: createLedDanceFloorGrid(rows, columns, (r, c) => `tile_${r}_${c}`),
});

describe('LED dance floor RGBW patch', () => {
  it('creates a stable row-major grid without pre-arming DMX', () => {
    const tiles = createLedDanceFloorGrid(2, 3, (r, c) => `t_${r}_${c}`);
    expect(tiles).toHaveLength(6);
    expect(tiles.map((tile) => [tile.row, tile.column])).toEqual([[0,0],[0,1],[0,2],[1,0],[1,1],[1,2]]);
    expect(tiles.every((tile) => tile.universe === null && tile.address === null)).toBe(true);
  });

  it('resizes the grid while preserving retained tile identity and patch data', () => {
    const source = floor(2, 2);
    const patched = autoPatchLedDanceFloor(source, 1, 1);
    const resized = resizeLedDanceFloor({ ...source, tiles: patched.tiles }, 3, 1, (row, column) => `new_${row}_${column}`);
    expect(resized.tiles).toHaveLength(3);
    expect(resized.tiles[0]).toMatchObject({ id: 'tile_0_0', universe: 1, address: 1 });
    expect(resized.tiles[1]).toMatchObject({ id: 'new_1_0', row: 1, column: 0, universe: null, address: null });
    expect(resized.tiles[2]).toMatchObject({ id: 'new_2_0', row: 2, column: 0, universe: null, address: null });
  });

  it('assigns four consecutive channels per tile', () => {
    const result = autoPatchLedDanceFloor(floor(), 1, 1);
    expect(result.patched).toBe(4);
    expect(result.tiles.map((tile) => [tile.universe, tile.address])).toEqual([[1,1],[1,5],[1,9],[1,13]]);
    expect(result.issues).toEqual([]);
  });

  it('uses the first contiguous four-channel gap rather than skipping a partially occupied block', () => {
    const result = autoPatchLedDanceFloor(floor(1, 1), 1, 1, [{ universe: 1, address: 1, channels: 1 }]);
    expect(result.tiles[0]).toMatchObject({ universe: 1, address: 2 });
  });

  it('never splits an RGBW tile across universes', () => {
    const result = autoPatchLedDanceFloor(floor(1, 2), 1, 509);
    expect(result.tiles.map((tile) => [tile.universe, tile.address])).toEqual([[1,509],[2,1]]);
  });

  it('skips occupied slots and detects an occupied-range collision', () => {
    const result = autoPatchLedDanceFloor(floor(1, 1), 1, 1, [{ universe: 1, address: 1, channels: 4 }]);
    expect(result.tiles[0]).toMatchObject({ universe: 1, address: 5 });
    const collision = { ...floor(1, 1), tiles: [{ ...floor(1, 1).tiles[0]!, universe: 1, address: 1 }] };
    expect(validateLedDanceFloorPatch(collision, [{ universe: 1, address: 1, channels: 4 }])).toHaveLength(4);
  });

  it('converts patched tiles into standard RGBW fixtures for the existing engine', () => {
    const source = floor(2, 2);
    const patched = autoPatchLedDanceFloor(source, 1, 1);
    const configured = { ...source, tiles: patched.tiles };
    const fixtures = ledDanceFloorFixtures(configured);
    expect(fixtures).toHaveLength(4);
    expect(fixtures[0]).toMatchObject({
      id: 'tile_0_0', profileId: LED_DANCE_FLOOR_RGBW_PROFILE.id, mode: 'RGBW 4ch',
      universe: 1, address: 1, mount: 'floor', height: 0,
    });
    expect(fixtures[0]!.tags).toContain('led-dance-floor');
    expect(mergeLedDanceFloorProfile([])).toContainEqual(LED_DANCE_FLOOR_RGBW_PROFILE);
    expect(mergeLedDanceFloorProfile([LED_DANCE_FLOOR_RGBW_PROFILE])).toHaveLength(1);
  });

  it('replaces generated floor fixtures without touching conventional fixtures', () => {
    const source = floor(1, 1);
    const patched = autoPatchLedDanceFloor(source, 1, 1);
    const generated = ledDanceFloorFixtures({ ...source, tiles: patched.tiles });
    const conventional = { ...generated[0]!, id: 'fixture_par', name: 'PAR', tags: [] };
    const merged = mergeLedDanceFloorFixtures([conventional], [{ ...source, tiles: patched.tiles }]);
    expect(merged.map((fixture) => fixture.id)).toEqual(['fixture_par', 'tile_0_0']);
  });

  it('rejects a physical floor footprint outside the stage coordinate range', () => {
    const oversized = { ...floor(64, 64), tileWidth: 5, tileDepth: 5, gap: 0.1 };
    expect(validateLedDanceFloorPatch(oversized).some((message) => message.includes('dépasse les limites'))).toBe(true);
  });

  it('rejects duplicate physical cells and invalid RGBW end addresses', () => {
    const duplicate = { ...floor(1, 2), tiles: [floor(1, 2).tiles[0]!, { ...floor(1, 2).tiles[1]!, column: 0 }] };
    expect(validateLedDanceFloorPatch(duplicate).some((message) => message.includes('même position'))).toBe(true);
    const invalid = { ...floor(1, 1), tiles: [{ ...floor(1, 1).tiles[0]!, universe: 1, address: 510 }] };
    expect(validateLedDanceFloorPatch(invalid).some((message) => message.includes('509'))).toBe(true);
  });
});
