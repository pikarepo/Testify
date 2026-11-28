import type {
  IAttemptRepository,
  IProfileRepository,
  IQuestionRepository,
  IResponseRepository,
} from 'app-domain';
import { AnalyticsAppService } from './application/analytics.app.service';
import { ResponseRepository } from './infrastructure/response.repository';
import { AnalyticsController } from './presentation/analytics.controller';

export function createAnalyticsModule(input: {
  profiles: IProfileRepository;
  attempts: IAttemptRepository;
  questions: IQuestionRepository;
  responses?: IResponseRepository;
}) {
  const responses = input.responses ?? new ResponseRepository();
  const appService = new AnalyticsAppService(
    input.profiles,
    input.attempts,
    responses,
    input.questions,
  );
  const controller = new AnalyticsController(appService);

  return { controller, appService, responses };
}
