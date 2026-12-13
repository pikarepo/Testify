import { z } from 'zod';

export const positionSchema = z.coerce.number().int().min(0).max(10_000);
export const defaultPositionSchema = positionSchema.default(0);

export type positionType = z.infer<typeof positionSchema>;
export type defaultPositionType = z.infer<typeof defaultPositionSchema>;
