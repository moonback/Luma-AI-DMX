import { describe, expect, it } from 'vitest';
import { autoPatchLedDanceFloor, createLedDanceFloorGrid, validateLedDanceFloorPatch } from '../../src/core/visualizer/ledDanceFloor';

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

  it('assigns four consecutive channels per tile', () => {
    const result = autoPatchLedDanceFloor(floor(), 1, 1);
    expect(result.patched).toBe(4);
    expect(result.tiles.map((tile) => [tile.universe, tile.address])).toEqual([[1,1],[1,5],[1,9],[1,13]]);
    expect(result.issues).toEqual([]);
  });

  it('never splits an RGBW tile across universes', () => {
    const result = autoPatchLedDanceFloor(floor(1, 2), 1, 509);
    expect(result.tiles.map((tile) => [tile.universe, tile.address])).toEqual([[1,509],[2,1]]);
  });

  it('skips occupied slots and detects an occupied-range collision', () => {
    const result = autoPatchLedDanceFloor(floor(1, 1), 1, 1, [{ universe: 1, address: 1, channels: 4 }]);
    expect(result.tiles[0]).toMatchObject({ universe: 1, address: 5 });
    const collision = { ...floor(1, 1), tiles: [{ ...floor(1, 1).tiles[0], universe: 1, address: 1 }] };
    expect(validateLedDanceFloorPatch(collision, [{ universe: 1, address: 1, channels: 4 }])).toHaveLength(4);
  });

  it('rejects duplicate physical cells and invalid RGBW end addresses', () => {
    const duplicate = { ...floor(1, 2), tiles: [floor(1, 2).tiles[0], { ...floor(1, 2).tiles[1], column: 0 }] };
    expect(validateLedDanceFloorPatch(duplicate).some((message) => message.includes('même position'))).toBe(true);
    const invalid = { ...floor(1, 1), tiles: [{ ...floor(1, 1).tiles[0], universe: 1, address: 510 }] };
    expect(validateLedDanceFloorPatch(invalid).some((message) => message.includes('maximale : 509'))).toBe(true);
  });
});
