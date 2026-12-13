import type { z } from 'zod';

import { reasonSchema } from './reason-schema';

export const optionalReasonSchema = reasonSchema.optional();

export type optionalReasonType = z.infer<typeof optionalReasonSchema>;
