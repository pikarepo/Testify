import { ForbiddenError } from 'app-domain';
import {
  EnrollmentCodeCreateDTOSchema,
  EnrollmentCodeListQuerySchema,
  EnrollmentCodeUpdateDTOSchema,
  VerifyEnrollmentCodeDTOSchema,
} from 'app-shared';
import type { Context } from 'hono';
import { z } from 'zod';
import { BaseController } from '../../../core/controller/base.controller';
import type { EnrollmentAppService } from '../application/enrollment.app.service';

const IdSchema = z.uuid();

export class EnrollmentController extends BaseController<EnrollmentAppService> {
  verify = async (c: Context) => {
    this.noCache(c);
    const { code } = await this.body(c, VerifyEnrollmentCodeDTOSchema);
    return this.ok(c, await this.service.verify(code));
  };

  join = async (c: Context) => {
    this.noCache(c);
    const profile = c.get('profile');
    if (profile.role !== 'student') {
      throw new ForbiddenError('Only student accounts can join a class this way.');
    }
    const { code } = await this.body(c, VerifyEnrollmentCodeDTOSchema);
    return this.ok(c, await this.service.joinClass(c.get('userId'), code));
  };

  list = async (c: Context) => {
    this.noCache(c);
    const { classId } = this.query(c, EnrollmentCodeListQuerySchema);
    return this.ok(c, await this.service.list(classId));
  };

  create = async (c: Context) =>
    this.created(
      c,
      await this.service.create(c.get('userId'), await this.body(c, EnrollmentCodeCreateDTOSchema)),
    );

  update = async (c: Context) =>
    this.ok(
      c,
      await this.service.update(
        this.param(c, 'id', IdSchema),
        await this.body(c, EnrollmentCodeUpdateDTOSchema),
      ),
    );

  remove = async (c: Context) => {
    await this.service.delete(this.param(c, 'id', IdSchema));
    return this.noContent(c);
  };
}
