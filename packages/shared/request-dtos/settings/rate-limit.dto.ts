import { z } from 'zod';
import {
  booleanSchema,
  coerceIntSchema,
  defaultRateAuthMaxSchema,
  defaultRateIpMaxSchema,
  defaultRateLoginMaxSchema,
  defaultRateMaxSchema,
  defaultRateOverallMaxSchema,
  defaultRateSubmitMaxSchema,
  defaultTrueBooleanSchema,
  defaultWindowMsSchema,
} from '../../dtos';

export const rateLimitFields = {
  enabled: booleanSchema,
  windowMs: coerceIntSchema.min(1_000).max(3_600_000),
  max: coerceIntSchema.min(1).max(100_000),
  ipMax: coerceIntSchema.min(1).max(100_000),
  overallMax: coerceIntSchema.min(1).max(1_000_000),
  authMax: coerceIntSchema.min(1).max(100_000),
  loginMax: coerceIntSchema.min(1).max(100_000),
  submitMax: coerceIntSchema.min(1).max(100_000),
};

export const rateLimitDefaults = {
  enabled: true,
  windowMs: 60_000,
  max: 120,
  ipMax: 300,
  overallMax: 2_000,
  authMax: 30,
  loginMax: 30,
  submitMax: 10,
};

export const rateLimitSettingsDto = z.object({
  enabled: defaultTrueBooleanSchema,
  windowMs: defaultWindowMsSchema,
  max: defaultRateMaxSchema,
  ipMax: defaultRateIpMaxSchema,
  overallMax: defaultRateOverallMaxSchema,
  authMax: defaultRateAuthMaxSchema,
  loginMax: defaultRateLoginMaxSchema,
  submitMax: defaultRateSubmitMaxSchema,
});

export type RateLimitSettings = z.infer<typeof rateLimitSettingsDto>;
export type rateLimitSettingsType = z.infer<typeof rateLimitSettingsDto>;
