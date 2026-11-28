import { BankStatsQuerySchema, PracticeQuerySchema, QuizScopeQuerySchema } from 'app-shared';
import type { Context } from 'hono';
import { BaseController } from '../../../core/controller/base.controller';
import type { QuizAppService } from '../application/quiz.app.service';

export class QuizController extends BaseController<QuizAppService> {
  getBlueprint = async (c: Context) => {
    // The blueprint depends on the signed-in profile's class, so it must not be
    // cached publicly or reused across viewers.
    this.noCache(c);
    const scope = this.query(c, QuizScopeQuerySchema);
    return this.ok(c, await this.service.getBlueprint(c.get('profile'), scope));
  };

  getPractice = async (c: Context) => {
    const query = this.query(c, PracticeQuerySchema);
    return this.ok(c, await this.service.getPractice(query, c.get('profile')));
  };

  getBankStats = async (c: Context) => {
    const { subjectId } = this.query(c, BankStatsQuerySchema);
    return this.ok(c, await this.service.getBankStats(subjectId));
  };
}
