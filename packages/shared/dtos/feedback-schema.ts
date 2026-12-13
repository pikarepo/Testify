import { z } from 'zod';

export const feedbackSchema = z.string().trim().max(500);
export const optionalFeedbackSchema = feedbackSchema.optional();

export type feedbackType = z.infer<typeof feedbackSchema>;
export type optionalFeedbackType = z.infer<typeof optionalFeedbackSchema>;
