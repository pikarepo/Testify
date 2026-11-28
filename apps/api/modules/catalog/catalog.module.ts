import { CatalogAppService } from './application/catalog.app.service';
import { CatalogRepository } from './infrastructure/catalog.repository';
import { CatalogController } from './presentation/catalog.controller';

export function createCatalogModule() {
  const repository = new CatalogRepository();
  const appService = new CatalogAppService(repository);
  const controller = new CatalogController(appService);
  return { controller, appService, repository };
}
