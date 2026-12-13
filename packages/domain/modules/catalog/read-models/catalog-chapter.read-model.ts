import type {
  descriptionType,
  Id,
  positionType,
  questionCountType,
  titleType,
  weightType,
} from 'app-shared';

export interface CatalogTopicReadModel {
  id: Id;
  chapterId: Id;
  title: titleType;
  description: descriptionType;
  position: positionType;
  weightPercent: weightType;
  questionCount: questionCountType;
}

export interface CatalogChapterReadModel {
  id: Id;
  subjectId: Id;
  title: titleType;
  position: positionType;
  weightPercent: weightType;
  topics: CatalogTopicReadModel[];
}
