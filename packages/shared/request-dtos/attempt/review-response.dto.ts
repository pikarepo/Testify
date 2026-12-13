import { z } from 'zod';
import { optionalFeedbackSchema } from '../../dtos';

export const reviewResponseDto = z.object({
  awardedMarks: z.number().min(0).max(100),
  feedback: optionalFeedbackSchema,
});

export type reviewResponseType = z.infer<typeof reviewResponseDto>;
