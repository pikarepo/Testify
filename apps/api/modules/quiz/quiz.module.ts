import type { IQuestionRepository } from 'app-domain';
import type { CatalogAppService } from '../catalog/application/catalog.app.service';
import { QuizAppService } from './application/quiz.app.service';
import { FileQuestionRepository } from './infrastructure/question-bank.file';
import { QuizController } from './presentation/quiz.controller';

export function createQuizModule(input: {
  questions?: IQuestionRepository;
  catalog?: CatalogAppService;
}) {
  const questions = input.questions ?? new FileQuestionRepository();
  const appService = new QuizAppService(questions, input.catalog);
  const controller = new QuizController(appService);

  return { controller, appService, questions };
}
