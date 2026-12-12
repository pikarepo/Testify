import type { CatalogAppService } from '../catalog/application/catalog.app.service';
import { SubmissionAppService } from './application/submission.app.service';
import { SubmissionRepository } from './infrastructure/submission.repository';
import { SubmissionController } from './presentation/submission.controller';

export function createSubmissionModule(deps: { catalog: CatalogAppService }) {
  const repository = new SubmissionRepository();
  const appService = new SubmissionAppService(repository, deps.catalog);
  const controller = new SubmissionController(appService);
  return { controller, appService, repository };
}
