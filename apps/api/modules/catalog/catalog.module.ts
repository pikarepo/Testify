import type { IProfileRepository } from 'app-domain';
import { CatalogAppService } from './application/catalog.app.service';
import { AssignmentRepository } from './infrastructure/assignment.repository';
import { CatalogRepository } from './infrastructure/repositories/catalog.repository';
import { MidtermRepository } from './infrastructure/midterm.repository';
import { QuestionAssetRepository } from './infrastructure/question-asset.repository';
import { CatalogController } from './presentation/catalog.controller';

export function createCatalogModule(input: { profiles: IProfileRepository }) {
  const repository = new CatalogRepository();
  const appService = new CatalogAppService(
    repository,
    input.profiles,
    new AssignmentRepository(),
    new QuestionAssetRepository(),
    new MidtermRepository(),
  );
  const controller = new CatalogController(appService);
  return { controller, appService, repository };
}
