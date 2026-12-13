import type { Id } from '../../dtos';
import { idSchema } from '../../dtos';

export const studentIdParamDto = idSchema;
export const attemptIdParamDto = idSchema;

export type studentIdParamType = Id;
export type attemptIdParamType = Id;
