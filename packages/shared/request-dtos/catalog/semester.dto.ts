import { z } from 'zod';
import {
  codeSchema,
  nameSchema,
  nullableOptionalDateSchema,
  optionalBooleanSchema,
  optionalDateSchema,
} from '../../dtos';
import { hasAtLeastOneField } from '../../lib/validations/core';
import { validateDateRange } from '../../lib/validations/date-numeric';

const SemesterBaseSchema = z.object({
  code: codeSchema,
  name: nameSchema,
  startsOn: optionalDateSchema,
  endsOn: optionalDateSchema,
});

const dateRangeCheck = (v: { startsOn?: unknown; endsOn?: unknown }) =>
  validateDateRange(v.startsOn, v.endsOn);

export const semesterCreateDto = SemesterBaseSchema.refine(dateRangeCheck, {
  path: ['endsOn'],
  message: 'endsOn must be after startsOn',
});

const SemesterUpdateFieldsSchema = SemesterBaseSchema.partial().extend({
  startsOn: nullableOptionalDateSchema,
  endsOn: nullableOptionalDateSchema,
  isActive: optionalBooleanSchema,
});

export const semesterUpdateDto = SemesterUpdateFieldsSchema.refine(dateRangeCheck, {
  path: ['endsOn'],
  message: 'endsOn must be after startsOn',
}).refine(hasAtLeastOneField, 'Provide at least one field to update');

export type semesterCreateType = z.infer<typeof semesterCreateDto>;
export type semesterUpdateType = z.infer<typeof semesterUpdateDto>;
