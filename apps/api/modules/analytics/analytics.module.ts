import type {
  IAttemptRepository,
  IProfileRepository,
  IQuestionRepository,
  IResponseRepository,
} from 'app-domain';
import type { CatalogAppService } from '../catalog/application/catalog.app.service';
import { AnalyticsAppService } from './application/analytics.app.service';
import { ResponseRepository } from './infrastructure/response.repository';
import { AnalyticsController } from './presentation/analytics.controller';

export function createAnalyticsModule(input: {
  profiles: IProfileRepository;
  attempts: IAttemptRepository;
  questions: IQuestionRepository;
  responses?: IResponseRepository;
  /** Supplies class-scoped midterms, subjects and topics for progress views. */
  catalog: CatalogAppService;
}) {
  const responses = input.responses ?? new ResponseRepository();
  const appService = new AnalyticsAppService(
    input.profiles,
    input.attempts,
    responses,
    input.questions,
    input.catalog,
  );
  const controller = new AnalyticsController(appService);

  return { controller, appService, responses };
}
