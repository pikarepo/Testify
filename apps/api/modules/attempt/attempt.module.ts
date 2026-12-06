import type { IAttemptRepository, IQuestionRepository } from 'app-domain';
import type { CatalogAppService } from '../catalog/application/catalog.app.service';
import type { QuizAppService } from '../quiz/application/quiz.app.service';
import { AttemptAppService } from './application/attempt.app.service';
import { AttemptRepository } from './infrastructure/repositories/attempt.repository';
import { AttemptController } from './presentation/attempt.controller';

export function createAttemptModule(input: {
  questions: IQuestionRepository;
  attempts?: IAttemptRepository;
  quiz?: QuizAppService;
  catalog?: CatalogAppService;
}) {
  const attempts = input.attempts ?? new AttemptRepository();
  const appService = new AttemptAppService(
    input.questions,
    attempts,
    undefined,
    input.quiz,
    input.catalog,
  );
  const controller = new AttemptController(appService);

  return { controller, appService, attempts };
}
