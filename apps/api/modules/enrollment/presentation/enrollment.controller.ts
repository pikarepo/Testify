import { ForbiddenError } from 'app-domain';
import {
  enrollmentCodeCreateDto,
  enrollmentCodeListQueryDto,
  enrollmentCodeUpdateDto,
  idSchema,
  verifyEnrollmentCodeDto,
} from 'app-shared';
import type { Context } from 'hono';
import { BaseController } from '../../../core/controller/base.controller';
import type { EnrollmentAppService } from '../application/enrollment.app.service';

export class EnrollmentController extends BaseController<EnrollmentAppService> {
  verify = async (c: Context) => {
    this.noCache(c);
    const { code } = await this.body(c, verifyEnrollmentCodeDto);
    return this.ok(c, await this.service.verify(code));
  };

  join = async (c: Context) => {
    this.noCache(c);
    const profile = c.get('profile');
    if (profile.role !== 'student') {
      throw new ForbiddenError('Only student accounts can join a class this way.');
    }
    const { code } = await this.body(c, verifyEnrollmentCodeDto);
    return this.ok(c, await this.service.joinClass(c.get('userId'), code));
  };

  list = async (c: Context) => {
    this.noCache(c);
    const { classId } = this.query(c, enrollmentCodeListQueryDto);
    return this.ok(c, await this.service.list(classId));
  };

  create = async (c: Context) =>
    this.created(
      c,
      await this.service.create(c.get('userId'), await this.body(c, enrollmentCodeCreateDto)),
    );

  update = async (c: Context) =>
    this.ok(
      c,
      await this.service.update(
        this.param(c, 'id', idSchema),
        await this.body(c, enrollmentCodeUpdateDto),
      ),
    );

  remove = async (c: Context) => {
    await this.service.delete(this.param(c, 'id', idSchema));
    return this.noContent(c);
  };
}
