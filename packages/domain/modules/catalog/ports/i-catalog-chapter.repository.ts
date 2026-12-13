import type { Id } from 'app-shared';
import type { CatalogChapterState } from '../catalog-chapter.aggregate';

/** Store of chapters and their topics. */
export interface ICatalogChapterRepository {
  FindByIdOrThrow(id: Id): Promise<CatalogChapterState>;
  FindBySubject(subjectId: Id): Promise<CatalogChapterState[]>;
  /** One upsert: the chapter row and its topic rows. */
  Save(state: CatalogChapterState): Promise<void>;
}
