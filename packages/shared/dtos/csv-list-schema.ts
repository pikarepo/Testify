import { z } from 'zod';

export const csvListSchema = z.string().max(500);
export const optionalCsvListSchema = csvListSchema.optional();

export type csvListType = z.infer<typeof csvListSchema>;
export type optionalCsvListType = z.infer<typeof optionalCsvListSchema>;
