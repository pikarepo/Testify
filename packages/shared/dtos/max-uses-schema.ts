import { z } from 'zod';

export const maxUsesSchema = z.number().int().min(1).max(100_000);
export const optionalMaxUsesSchema = maxUsesSchema.nullable().optional();

export type maxUsesType = z.infer<typeof maxUsesSchema>;
export type optionalMaxUsesType = z.infer<typeof optionalMaxUsesSchema>;
