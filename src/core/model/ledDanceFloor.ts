import { z } from 'zod';
import { idSchema, nameSchema, universeSchema } from './primitives';

export const ledDanceFloorTileSchema = z.object({
  id: idSchema,
  row: z.number().int().min(0).max(63),
  column: z.number().int().min(0).max(63),
  enabled: z.boolean().default(true),
  universe: universeSchema.nullable().default(null),
  /** First of four consecutive RGBW DMX slots. Null means not patched. */
  address: z.number().int().min(1).max(509).nullable().default(null),
});
export type LedDanceFloorTile = z.infer<typeof ledDanceFloorTileSchema>;

export const ledDanceFloorSchema = z.object({
  id: idSchema,
  name: nameSchema,
  rows: z.number().int().min(1).max(64),
  columns: z.number().int().min(1).max(64),
  /** Physical dimensions of one tile, in metres. */
  tileWidth: z.number().positive().max(5).default(0.5),
  tileDepth: z.number().positive().max(5).default(0.5),
  gap: z.number().min(0).max(0.2).default(0.005),
  /** Centre of the floor in stage coordinates (metres). */
  position: z.object({ x: z.number().min(-100).max(100), y: z.number().min(-100).max(100) }).default({ x: 0, y: 0 }),
  rotation: z.number().min(-360).max(360).default(0),
  tiles: z.array(ledDanceFloorTileSchema).max(4096),
}).superRefine((floor, ctx) => {
  const ids = new Set<string>();
  const cells = new Set<string>();
  const addresses = new Set<string>();
  for (const [i, tile] of floor.tiles.entries()) {
    if (tile.row >= floor.rows || tile.column >= floor.columns) {
      ctx.addIssue({ code: 'custom', path: ['tiles', i], message: 'La dalle est en dehors de la grille' });
    }
    if (ids.has(tile.id)) ctx.addIssue({ code: 'custom', path: ['tiles', i, 'id'], message: 'Identifiant de dalle dupliqué' });
    ids.add(tile.id);
    const cell = `${tile.row}:${tile.column}`;
    if (cells.has(cell)) ctx.addIssue({ code: 'custom', path: ['tiles', i], message: 'Deux dalles occupent la même position' });
    cells.add(cell);
    if ((tile.universe === null) !== (tile.address === null)) {
      ctx.addIssue({ code: 'custom', path: ['tiles', i], message: 'Univers et adresse doivent être renseignés ensemble' });
    }
    if (tile.universe !== null && tile.address !== null) {
      if (tile.address > 509) ctx.addIssue({ code: 'custom', path: ['tiles', i, 'address'], message: 'Une dalle RGBW doit tenir dans un seul univers (adresse de départ maximale : 509)' });
      for (let offset = 0; offset < 4; offset++) {
        const key = `${tile.universe}:${tile.address + offset}`;
        if (addresses.has(key)) ctx.addIssue({ code: 'custom', path: ['tiles', i, 'address'], message: 'Chevauchement de canaux DMX entre dalles' });
        addresses.add(key);
      }
    }
  }
  const halfWidth = (floor.columns * floor.tileWidth + (floor.columns - 1) * floor.gap) / 2;
  const halfDepth = (floor.rows * floor.tileDepth + (floor.rows - 1) * floor.gap) / 2;
  const radians = (floor.rotation * Math.PI) / 180;
  const extentX = Math.abs(Math.cos(radians)) * halfWidth + Math.abs(Math.sin(radians)) * halfDepth;
  const extentY = Math.abs(Math.sin(radians)) * halfWidth + Math.abs(Math.cos(radians)) * halfDepth;
  if (Math.abs(floor.position.x) + extentX > 100) {
    ctx.addIssue({ code: 'custom', path: ['position', 'x'], message: 'La piste dépasse les limites de position des fixtures (-100 à 100 m)' });
  }
  if (Math.abs(floor.position.y) + extentY > 100) {
    ctx.addIssue({ code: 'custom', path: ['position', 'y'], message: 'La piste dépasse les limites de position des fixtures (-100 à 100 m)' });
  }
});
export type LedDanceFloor = z.infer<typeof ledDanceFloorSchema>;
