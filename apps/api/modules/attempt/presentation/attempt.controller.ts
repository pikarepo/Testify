import {
  AttemptIdParamSchema,
  SaveProgressDTOSchema,
  StartAttemptDTOSchema,
  SubmitAttemptDTOSchema,
} from 'app-shared';
import type { Context } from 'hono';
import { BaseController } from '../../../core/controller/base.controller';
import type { AttemptAppService } from '../application/attempt.app.service';

export class AttemptController extends BaseController<AttemptAppService> {
  start = async (c: Context) => {
    const dto = await this.body(c, StartAttemptDTOSchema);
    return this.created(
      c,
      await this.service.start(c.get('profile').id, dto, c.get('profile')),
    );
  };

  active = async (c: Context) => {
    this.noCache(c);
    return this.ok(c, await this.service.getActive(c.get('profile').id));
  };

  saveProgress = async (c: Context) => {
    const attemptId = this.param(c, 'id', AttemptIdParamSchema);
    const dto = await this.body(c, SaveProgressDTOSchema);
    return this.ok(
      c,
      await this.service.saveProgress(c.get('profile').id, attemptId, dto),
    );
  };

  abandon = async (c: Context) => {
    const attemptId = this.param(c, 'id', AttemptIdParamSchema);
    return this.ok(c, await this.service.abandon(c.get('profile').id, attemptId));
  };

  submit = async (c: Context) => {
    const attemptId = this.param(c, 'id', AttemptIdParamSchema);
    const dto = await this.body(c, SubmitAttemptDTOSchema);
    return this.ok(c, await this.service.submit(c.get('profile').id, attemptId, dto));
  };

  listMine = async (c: Context) => {
    return this.ok(c, await this.service.listMine(c.get('profile').id, c.get('profile')));
  };

  getMine = async (c: Context) => {
    const attemptId = this.param(c, 'id', AttemptIdParamSchema);
    return this.ok(
      c,
      await this.service.getMine(c.get('profile').id, attemptId, c.get('profile')),
    );
  };
}
