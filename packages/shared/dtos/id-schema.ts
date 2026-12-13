import { z } from 'zod';

export const idSchema = z.uuid();
export const optionalIdSchema = idSchema.optional();
export const nullableIdSchema = idSchema.nullable();
export const nullableOptionalIdSchema = idSchema.nullable().optional();

export type Id = z.infer<typeof idSchema>;

export type idType = Id;
export type optionalIdType = z.infer<typeof optionalIdSchema>;
export type nullableIdType = z.infer<typeof nullableIdSchema>;
export type nullableOptionalIdType = z.infer<typeof nullableOptionalIdSchema>;

export const defaultEmptySubjectIdsSchema = z.array(idSchema).max(100).default([]);

export type defaultEmptySubjectIdsType = z.infer<typeof defaultEmptySubjectIdsSchema>;

export const defaultEmptyChapterIdsSchema = z.array(idSchema).max(1000).default([]);

export type defaultEmptyChapterIdsType = z.infer<typeof defaultEmptyChapterIdsSchema>;

export const optionalTopicIdsSchema = z.array(idSchema).max(30).optional();
export type optionalTopicIdsType = z.infer<typeof optionalTopicIdsSchema>;

export const optionalSubjectIds100Schema = z.array(idSchema).max(100).optional();
export type optionalSubjectIds100Type = z.infer<typeof optionalSubjectIds100Schema>;

export const optionalChapterIds1000Schema = z.array(idSchema).max(1000).optional();
export type optionalChapterIds1000Type = z.infer<typeof optionalChapterIds1000Schema>;
