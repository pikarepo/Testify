import { z } from 'zod';
import { optionalUrlInputSchema, titleSchema } from '../../dtos';
import { contentLinkKindSchema } from '../literals.dto';

export const contentLinkDto = z.object({
  title: titleSchema,
  kind: contentLinkKindSchema,
  url: optionalUrlInputSchema,
});

export const contentUploadDto = z.object({
  title: titleSchema,
});
export type contentLinkType = z.infer<typeof contentLinkDto>;
export type contentUploadType = z.infer<typeof contentUploadDto>;
