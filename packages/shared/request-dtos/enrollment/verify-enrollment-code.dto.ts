import { z } from 'zod';
import { codeInputSchema } from '../../dtos';

export const verifyEnrollmentCodeDto = z.object({
  code: codeInputSchema,
});

export type verifyEnrollmentCodeType = z.infer<typeof verifyEnrollmentCodeDto>;
