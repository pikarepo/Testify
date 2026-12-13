import { z } from 'zod';

export const stringIdSchema = z.string().min(1);

export type stringIdType = z.infer<typeof stringIdSchema>;

export const categoryId80Schema = z.string().min(1).max(80);
export type categoryId80Type = z.infer<typeof categoryId80Schema>;

export const optionalCategoryIdsSchema = z.array(categoryId80Schema).max(30).optional();
export type optionalCategoryIdsType = z.infer<typeof optionalCategoryIdsSchema>;
