import type {
  CategorySnapshot,
  IQuestionRepository,
  QuestionFilter,
  QuestionSnapshot,
} from 'app-domain';
import type { CatalogChapter, CatalogTopic } from 'app-shared';
import type { CatalogAppService } from '../../catalog/application/catalog.app.service';

const PAGE_SIZE = 1_000;

/**
 * Category/topic lookup for analytics, backed by the live catalog.
 *
 * Attempt responses store catalog topic ids as `categoryId`. The legacy file
 * bank has no matching rows, so reports would otherwise label every result with
 * a raw UUID (or a stale legacy name). Analytics only needs `listCategories()`;
 * the question methods exist to satisfy IQuestionRepository and deliberately
 * stay empty so nothing accidentally reads the old bank through this adapter.
 */
export class CatalogCategoryRepository implements IQuestionRepository {
  constructor(private readonly catalog: CatalogAppService) {}

  async listCategories(): Promise<CategorySnapshot[]> {
    const [chapters, topics] = await Promise.all([this.allChapters(), this.allTopics()]);
    const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]));

    return topics
      .map((topic) => {
        const chapter = chapterById.get(topic.chapterId);
        const weightPercent = chapter
          ? Math.round(((chapter.weightPercent * topic.weightPercent) / 100) * 100) / 100
          : topic.weightPercent;
        return {
          id: topic.id,
          name: chapter ? `${chapter.title} · ${topic.title}` : topic.title,
          description: topic.description || chapter?.title || '',
          weightPercent,
          sortOrder: chapter ? chapter.position * 1_000 + topic.position : topic.position,
        };
      })
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async listQuestions(_filter?: QuestionFilter): Promise<QuestionSnapshot[]> {
    return [];
  }

  async findByIds(_ids: string[]): Promise<QuestionSnapshot[]> {
    return [];
  }

  private async allChapters(): Promise<CatalogChapter[]> {
    const chapters: CatalogChapter[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const page = await this.catalog.listAllChapters(PAGE_SIZE, offset);
      chapters.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
    return chapters;
  }

  private async allTopics(): Promise<CatalogTopic[]> {
    const topics: CatalogTopic[] = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const page = await this.catalog.listTopics(undefined, undefined, PAGE_SIZE, offset);
      topics.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
    return topics;
  }
}
