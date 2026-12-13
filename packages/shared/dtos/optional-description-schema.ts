import type { z } from 'zod';

import { descriptionSchema } from './description-schema';

export const optionalDescriptionSchema = descriptionSchema.optional();

export type optionalDescriptionType = z.infer<typeof optionalDescriptionSchema>;
