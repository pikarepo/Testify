import { z } from 'zod';

import { EMAIL_DOMAIN_PATTERN, normalizeEmailDomain } from '../../email-domain';

export const emailDomainDto = z
  .string()
  .trim()
  .min(1)
  .max(253)
  .transform(normalizeEmailDomain)
  .refine((value) => EMAIL_DOMAIN_PATTERN.test(value), {
    message: 'Enter a valid email domain such as superior.edu.pk.',
  });
export type emailDomainType = z.infer<typeof emailDomainDto>;
