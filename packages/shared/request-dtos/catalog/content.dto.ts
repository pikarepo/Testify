import { z } from 'zod';
import {
  nullableIdSchema,
  nullableOptionalIdSchema,
  optionalUrlInputSchema,
  titleSchema,
} from '../../dtos';
import { contentLinkKindSchema } from '../literals.dto';

export const contentFolderNameSchema = z
  .string()
  .trim()
  .min(1, 'Folder name is required.')
  .max(120, 'Folder names must be 120 characters or less.');

export const contentFolderCreateDto = z.object({
  name: contentFolderNameSchema,
});

export const contentFolderUpdateDto = z.object({
  name: contentFolderNameSchema,
});

export const contentMoveDto = z.object({
  folderId: nullableIdSchema,
});

export const contentLinkDto = z.object({
  title: titleSchema,
  kind: contentLinkKindSchema,
  url: optionalUrlInputSchema,
  folderId: nullableOptionalIdSchema,
});

export const contentUploadDto = z.object({
  title: titleSchema,
});
export type contentLinkType = z.infer<typeof contentLinkDto>;
export type contentUploadType = z.infer<typeof contentUploadDto>;
export type contentFolderCreateType = z.infer<typeof contentFolderCreateDto>;
export type contentFolderUpdateType = z.infer<typeof contentFolderUpdateDto>;
export type contentMoveType = z.infer<typeof contentMoveDto>;
