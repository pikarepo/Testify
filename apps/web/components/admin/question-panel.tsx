'use client';

import {
  catalogService,
  useCatalogMutation,
  useCatalogQuestions,
  useChapters,
  useSubjects,
  useTopics,
} from 'app-frontend';
import type {
  CatalogChapter,
  CatalogQuestion,
  CatalogTopic,
  DifficultyLevelValue,
  Id,
  QuestionKindValue,
  QuestionTypeValue,
} from 'app-shared';
import { Check, FileText, Image as ImageIcon, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { UploadProgress } from '@/components/ui/upload-progress';
import {
  DIFFICULTIES,
  DIFFICULTY_MODES,
  DIRECT_STYLE,
  inputClass,
  normalizeQuestionType,
  QUESTION_KINDS,
  questionKindLabel,
  questionTypeLabel,
  resolveQuestionScope,
  STYLE_OPTIONS,
  useAdminAction,
} from './admin-shared';

interface QuestionEditorValues {
  prompt: string;
  questionKind: QuestionKindValue;
  expectedAnswer: string;
  answerHint: string;
  options: string[];
  correctOption: number;
  concept: string;
  difficulty: string;
  type: string;
  chapterId: Id;
  topicId: Id;
  position: number;
}

/** Stacked, labelled editor: touch-friendly and kind-aware (no 13-field inline wrap). */
function QuestionEditor({
  question,
  chapters,
  topics,
  onSave,
  onCancel,
}: {
  question: CatalogQuestion;
  chapters: CatalogChapter[];
  topics: CatalogTopic[];
  onSave: (values: QuestionEditorValues) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<QuestionKindValue>(question.questionKind ?? 'mcq');
  const isMcq = kind === 'mcq';

  return (
    <form
      className="grid w-full gap-3 rounded-lg border border-primary/30 bg-primary-soft/30 p-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const read = (name: string) => String(form.get(name) ?? '');
        onSave({
          prompt: read('prompt'),
          questionKind: kind,
          expectedAnswer: isMcq ? '' : read('expectedAnswer'),
          answerHint: isMcq ? '' : read('answerHint'),
          options: isMcq ? [1, 2, 3, 4].map((index) => read(`option${index}`)) : [],
          correctOption: isMcq ? Number(read('correctOption')) : 0,
          concept: read('concept'),
          difficulty: read('difficulty'),
          type: normalizeQuestionType(read('type')),
          chapterId: read('chapterId'),
          topicId: read('topicId'),
          position: Number(read('position')),
        });
      }}
    >
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        <span className="text-sm text-muted-foreground">Prompt</span>
        <input name="prompt" defaultValue={question.prompt} required className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Question kind</span>
        <select
          name="questionKind"
          value={kind}
          onChange={(event) => setKind(event.target.value as QuestionKindValue)}
          className={inputClass}
        >
          {QUESTION_KINDS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Difficulty</span>
        <select name="difficulty" defaultValue={question.difficulty} className={inputClass}>
          {DIFFICULTIES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Style</span>
        <select
          name="type"
          defaultValue={normalizeQuestionType(question.type)}
          className={inputClass}
        >
          {STYLE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Concept</span>
        <input name="concept" defaultValue={question.concept} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Order</span>
        <input
          name="position"
          type="number"
          min="0"
          defaultValue={question.position}
          className={inputClass}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Chapter</span>
        <select name="chapterId" defaultValue={question.chapterId} className={inputClass}>
          {chapters.map((chapter) => (
            <option key={chapter.id} value={chapter.id}>
              {chapter.title}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-sm text-muted-foreground">Topic</span>
        <select name="topicId" defaultValue={question.topicId} className={inputClass}>
          {topics.map((topic) => (
            <option key={topic.id} value={topic.id}>
              {topic.title}
            </option>
          ))}
        </select>
      </label>

      {isMcq ? (
        <>
          {[1, 2, 3, 4].map((index) => (
            <label key={index} className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Option {index}</span>
              <input
                name={`option${index}`}
                defaultValue={question.options[index - 1] ?? ''}
                required
                className={inputClass}
              />
            </label>
          ))}
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-sm text-muted-foreground">Correct option</span>
            <select
              name="correctOption"
              defaultValue={String(question.correctOption)}
              className={inputClass}
            >
              {[0, 1, 2, 3].map((value) => (
                <option key={value} value={value}>
                  Option {value + 1}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            <span className="text-sm text-muted-foreground">Expected answer (required)</span>
            <textarea
              name="expectedAnswer"
              defaultValue={question.expectedAnswer ?? ''}
              required
              className={`${inputClass} min-h-24`}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            <span className="text-sm text-muted-foreground">Answer hint</span>
            <input
              name="answerHint"
              defaultValue={question.answerHint ?? ''}
              className={inputClass}
            />
          </label>
        </>
      )}

      <div className="flex items-center gap-2 sm:col-span-2">
        <Button className="min-h-11" size="sm" type="submit">
          <Save /> Save
        </Button>
        <Button className="min-h-11" size="sm" variant="ghost" type="button" onClick={onCancel}>
          <X /> Cancel
        </Button>
      </div>
    </form>
  );
}

function QuestionRow({
  question,
  chapters,
  topics,
}: {
  question: CatalogQuestion;
  chapters: CatalogChapter[];
  topics: CatalogTopic[];
}) {
  const [editing, setEditing] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [progressState, setProgressState] = useState<{
    value: number;
    label: string;
  } | null>(null);
  const action = useAdminAction();

  const update = useCatalogMutation((input: { id: Id; patch: Record<string, unknown> }) =>
    catalogService.updateQuestion(input.id, input.patch),
  );
  const remove = useCatalogMutation(catalogService.deleteQuestion);
  const uploadImage = useCatalogMutation(
    (input: { file: File; onProgress?: (loaded: number, total: number) => void }) =>
      catalogService.uploadQuestionAsset(question.id, 'image', input.file, {
        onProgress: input.onProgress,
      }),
  );
  const uploadPdf = useCatalogMutation(
    (input: { file: File; onProgress?: (loaded: number, total: number) => void }) =>
      catalogService.uploadQuestionAsset(question.id, 'pdf', input.file, {
        onProgress: input.onProgress,
      }),
  );
  const removeAsset = useCatalogMutation((kind: 'image' | 'pdf') =>
    catalogService.removeQuestionAsset(question.id, kind),
  );

  if (editing) {
    return (
      <QuestionEditor
        question={question}
        chapters={chapters}
        topics={topics}
        onCancel={() => setEditing(false)}
        onSave={(values) => {
          const chapterId = resolveQuestionScope(
            question.subjectId,
            values.chapterId,
            values.topicId,
            chapters,
            topics,
            action,
          );
          if (!chapterId) return;
          const patch: Record<string, unknown> = {
            prompt: values.prompt,
            questionKind: values.questionKind,
            concept: values.concept,
            difficulty: values.difficulty,
            type: values.type,
            chapterId,
            topicId: values.topicId,
            position: values.position,
          };
          if (values.questionKind === 'mcq') {
            if (values.options.some((option) => !option.trim())) {
              action.fail(new Error('Fill all four options for an MCQ.'));
              return;
            }
            patch.options = values.options;
            patch.correctOption = values.correctOption;
            patch.expectedAnswer = null;
            patch.answerHint = null;
          } else {
            if (!values.expectedAnswer.trim()) {
              action.fail(
                new Error('An expected answer is required for short/long answer questions.'),
              );
              return;
            }
            patch.expectedAnswer = values.expectedAnswer;
            patch.answerHint = values.answerHint || null;
          }
          update.mutate(
            { id: question.id, patch },
            {
              onError: action.fail,
              onSuccess: () => {
                setEditing(false);
                action.done('Question updated.');
              },
            },
          );
        }}
      />
    );
  }

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm">{question.prompt}</p>
          <p className="text-sm text-muted-foreground">
            Kind: {questionKindLabel(question.questionKind)} · Difficulty: {question.difficulty} ·
            Style: {questionTypeLabel(question.type)}
            {question.questionKind === 'mcq'
              ? ` · correct option ${question.correctOption + 1}`
              : ` · expected answer: ${question.expectedAnswer?.trim() || 'none'}`}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {question.imageUrl && (
            <Badge variant="muted">
              <ImageIcon className="size-3" /> image
            </Badge>
          )}
          {question.attachmentUrl && (
            <Badge variant="muted">
              <FileText className="size-3" /> PDF
            </Badge>
          )}
          <Button size="icon" variant="ghost" onClick={() => setEditing(true)}>
            <Pencil className="size-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => remove.mutate(question.id, { onError: action.fail })}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="file"
          accept="image/*"
          className="w-full max-w-sm"
          onChange={(event) => setImageFile(event.target.files?.[0] ?? null)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!imageFile || uploadImage.isPending}
          onClick={() => {
            if (!imageFile) return;
            const label = 'Uploading question image…';
            setProgressState({ value: 0, label });
            uploadImage.mutate(
              {
                file: imageFile,
                onProgress: (loaded, total) =>
                  setProgressState({
                    value: total > 0 ? (loaded / total) * 100 : 0,
                    label,
                  }),
              },
              {
                onError: (error) => {
                  setProgressState(null);
                  action.fail(error);
                },
                onSuccess: () => {
                  setProgressState(null);
                  setImageFile(null);
                  action.done('Question image uploaded.');
                },
              },
            );
          }}
        >
          {uploadImage.isPending ? 'Uploading…' : 'Upload image'}
        </Button>
        {question.imageUrl && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              removeAsset.mutate('image', {
                onError: action.fail,
                onSuccess: () => action.done('Question image removed.'),
              })
            }
          >
            Remove image
          </Button>
        )}
        <input
          type="file"
          accept="application/pdf"
          className="w-full max-w-sm"
          onChange={(event) => setPdfFile(event.target.files?.[0] ?? null)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!pdfFile || uploadPdf.isPending}
          onClick={() => {
            if (!pdfFile) return;
            const label = 'Uploading question PDF…';
            setProgressState({ value: 0, label });
            uploadPdf.mutate(
              {
                file: pdfFile,
                onProgress: (loaded, total) =>
                  setProgressState({
                    value: total > 0 ? (loaded / total) * 100 : 0,
                    label,
                  }),
              },
              {
                onError: (error) => {
                  setProgressState(null);
                  action.fail(error);
                },
                onSuccess: () => {
                  setProgressState(null);
                  setPdfFile(null);
                  action.done('Question PDF uploaded.');
                },
              },
            );
          }}
        >
          {uploadPdf.isPending ? 'Uploading…' : 'Upload PDF'}
        </Button>
        {question.attachmentUrl && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              removeAsset.mutate('pdf', {
                onError: action.fail,
                onSuccess: () => action.done('Question PDF removed.'),
              })
            }
          >
            Remove PDF
          </Button>
        )}
      </div>
      <UploadProgress
        value={progressState?.value ?? null}
        label={progressState?.label}
        className="max-w-sm"
      />
    </div>
  );
}

export function QuestionPanel() {
  const { data: subjects = [] } = useSubjects();
  const [subjectId, setSubjectId] = useState('');
  const { data: chapters = [] } = useChapters(subjectId || undefined);
  const [chapterId, setChapterId] = useState('');
  const { data: topics = [] } = useTopics({
    subjectId: subjectId || undefined,
    chapterId: chapterId || undefined,
  });
  const [topicId, setTopicId] = useState('');
  const [kindFilter, setKindFilter] = useState<QuestionKindValue | ''>('');
  const [typeFilter, setTypeFilter] = useState<QuestionTypeValue[]>([]);
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyLevelValue | 'mixed'>('mixed');
  const [newKind, setNewKind] = useState<QuestionKindValue>('mcq');
  // Direct MCQs are the common case; an explicit style choice sticks until reset.
  const [newStyle, setNewStyle] = useState<QuestionTypeValue>(DIRECT_STYLE);
  const [bulkKind, setBulkKind] = useState<QuestionKindValue>('mcq');
  const [bulkExpectedAnswer, setBulkExpectedAnswer] = useState('');
  const [bulkAnswerHint, setBulkAnswerHint] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const offset = (page - 1) * pageSize;
  const scope = {
    subjectId: subjectId || undefined,
    chapterId: chapterId || undefined,
    topicId: topicId || undefined,
  };
  const filtersActive =
    Boolean(kindFilter) || typeFilter.length > 0 || difficultyFilter !== 'mixed';
  // The list endpoint accepts questionKinds (CSV/array), types (CSV/array) and
  // difficultyMode. `types` is extended locally until the catalog hook/service
  // expose it in their scope types; the service already serialises extra scope
  // fields as query params. The local filter below remains the fallback.
  type QuestionScope = Parameters<typeof useCatalogQuestions>[0] & {
    types?: QuestionTypeValue[];
  };
  const questionScope: QuestionScope = {
    ...scope,
    ...(kindFilter ? { questionKinds: [kindFilter] } : {}),
    ...(typeFilter.length ? { types: typeFilter } : {}),
    ...(difficultyFilter !== 'mixed' ? { difficultyMode: difficultyFilter } : {}),
    limit: filtersActive ? 2000 : pageSize,
    offset: filtersActive ? 0 : offset,
    includeTotal: true,
  };
  const { data: questionData, refetch: refetchQuestions } = useCatalogQuestions(questionScope);
  useEffect(() => {
    if (filtersActive) void refetchQuestions();
  }, [filtersActive, refetchQuestions]);
  const fetchedQuestions = Array.isArray(questionData) ? questionData : (questionData?.items ?? []);
  const matchingQuestions = filtersActive
    ? fetchedQuestions.filter(
        (question) =>
          (!kindFilter || question.questionKind === kindFilter) &&
          (typeFilter.length === 0 || typeFilter.includes(normalizeQuestionType(question.type))) &&
          (difficultyFilter === 'mixed' || question.difficulty === difficultyFilter),
      )
    : fetchedQuestions;
  const questions = filtersActive
    ? matchingQuestions.slice((page - 1) * pageSize, page * pageSize)
    : fetchedQuestions;
  const total = filtersActive
    ? matchingQuestions.length
    : Array.isArray(questionData)
      ? fetchedQuestions.length
      : (questionData?.total ?? fetchedQuestions.length);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const action = useAdminAction();

  const createQuestion = useCatalogMutation(catalogService.createQuestion);
  const bulkUpload = useCatalogMutation(catalogService.uploadQuestions);
  const bulkDelete = useCatalogMutation(() =>
    catalogService.deleteQuestions({
      ...scope,
      confirm: 'DELETE' as const,
    }),
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Subject</span>
            <select
              className={inputClass}
              value={subjectId}
              onChange={(event) => {
                setSubjectId(event.target.value);
                setChapterId('');
                setTopicId('');
                setPage(1);
              }}
            >
              <option value="">Select subject</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Chapter</span>
            <select
              className={inputClass}
              value={chapterId}
              onChange={(event) => {
                setChapterId(event.target.value);
                setTopicId('');
                setPage(1);
              }}
              disabled={!subjectId}
            >
              <option value="">All chapters</option>
              {chapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>
                  {chapter.title}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Topic</span>
            <select
              className={inputClass}
              value={topicId}
              onChange={(event) => {
                setTopicId(event.target.value);
                setPage(1);
              }}
              disabled={!subjectId}
            >
              <option value="">All topics</option>
              {topics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.title}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Question kind</span>
            <select
              className={inputClass}
              value={kindFilter}
              onChange={(event) => {
                setKindFilter(event.target.value as QuestionKindValue | '');
                setPage(1);
              }}
            >
              <option value="">All kinds</option>
              {QUESTION_KINDS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            <span>Difficulty mode</span>
            <select
              className={inputClass}
              value={difficultyFilter}
              onChange={(event) => {
                setDifficultyFilter(event.target.value as DifficultyLevelValue | 'mixed');
                setPage(1);
              }}
            >
              {DIFFICULTY_MODES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-2 sm:col-span-2 lg:col-span-5">
            <p className="text-sm text-muted-foreground">
              Question styles (none selected = all styles)
            </p>
            <div className="flex flex-wrap gap-2">
              {STYLE_OPTIONS.map((style) => {
                const checked = typeFilter.includes(style.value);
                return (
                  <button
                    key={style.value}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => {
                      setTypeFilter((current) =>
                        current.includes(style.value)
                          ? current.filter((item) => item !== style.value)
                          : [...current, style.value],
                      );
                      setPage(1);
                    }}
                    className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                      checked ? 'border-primary bg-primary-soft text-primary' : 'border-border'
                    }`}
                  >
                    {checked && <Check className="size-4" />}
                    {style.label}
                  </button>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Bulk quiz upload</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const form = new FormData(formElement);
              try {
                const resolvedChapterId = resolveQuestionScope(
                  subjectId,
                  chapterId,
                  topicId,
                  chapters,
                  topics,
                  action,
                );
                if (!resolvedChapterId) return;
                const raw = JSON.parse(String(form.get('quizJson') ?? ''));
                if (!Array.isArray(raw) || raw.length === 0) {
                  throw new Error('Paste a JSON array with at least one question.');
                }
                const questionsToCreate = raw.map(
                  (item: Record<string, unknown>, index: number) => {
                    const kind = (item.questionKind as QuestionKindValue) ?? bulkKind;
                    const expectedAnswer =
                      item.expectedAnswer === undefined
                        ? bulkExpectedAnswer
                        : String(item.expectedAnswer ?? '');
                    const answerHint =
                      item.answerHint === undefined
                        ? bulkAnswerHint
                        : String(item.answerHint ?? '');
                    const base = {
                      subjectId,
                      chapterId: resolvedChapterId,
                      topicId,
                      prompt: String(item.prompt ?? ''),
                      concept: String(item.concept ?? ''),
                      difficulty: item.difficulty ?? 'moderate',
                      type: normalizeQuestionType(String(item.type ?? 'conceptual')),
                      questionKind: kind,
                      position: Number(item.position ?? index),
                    };
                    if (kind === 'mcq') {
                      return {
                        ...base,
                        options: item.options,
                        correctOption: Number(item.correctOption ?? 0),
                      };
                    }
                    return {
                      ...base,
                      expectedAnswer,
                      answerHint: answerHint || null,
                    };
                  },
                );
                const missingAnswer = questionsToCreate.findIndex(
                  (question) =>
                    question.questionKind !== 'mcq' &&
                    !String((question as { expectedAnswer?: string }).expectedAnswer ?? '').trim(),
                );
                if (missingAnswer >= 0) {
                  throw new Error(
                    `Question ${missingAnswer + 1}: expectedAnswer is required for short/long answers.`,
                  );
                }
                bulkUpload.mutate(questionsToCreate, {
                  onError: action.fail,
                  onSuccess: (result) => {
                    action.done(`${result.count} questions uploaded.`);
                    formElement.reset();
                    setBulkKind('mcq');
                    setBulkExpectedAnswer('');
                    setBulkAnswerHint('');
                  },
                });
              } catch (error) {
                action.fail(
                  error instanceof Error ? error.message : 'That JSON could not be parsed.',
                );
              }
            }}
          >
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">
                Question kind (JSON items may override)
              </span>
              <select
                className={inputClass}
                value={bulkKind}
                onChange={(event) => setBulkKind(event.target.value as QuestionKindValue)}
              >
                {QUESTION_KINDS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            {bulkKind === 'mcq' ? (
              <p className="self-end text-sm text-muted-foreground">
                MCQs need four unique options and a correctOption index from 0 to 3.
              </p>
            ) : (
              <div className="grid gap-3 sm:col-span-2">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-sm text-muted-foreground">Default expected answer</span>
                  <textarea
                    className={`${inputClass} min-h-24`}
                    value={bulkExpectedAnswer}
                    onChange={(event) => setBulkExpectedAnswer(event.target.value)}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-sm text-muted-foreground">Default answer hint</span>
                  <input
                    className={inputClass}
                    value={bulkAnswerHint}
                    onChange={(event) => setBulkAnswerHint(event.target.value)}
                  />
                </label>
              </div>
            )}
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              <span className="text-sm text-muted-foreground">Questions JSON</span>
              <textarea
                name="quizJson"
                rows={7}
                className={`${inputClass} min-h-[min(320px,45vh)] font-mono text-sm`}
                placeholder={
                  '[{"prompt":"...","questionKind":"mcq","options":["a","b","c","d"],"correctOption":0,"difficulty":"easy","type":"conceptual"},{"prompt":"...","questionKind":"short_answer","expectedAnswer":"...","answerHint":"..."}]'
                }
              />
            </label>
            <p className="text-sm text-muted-foreground sm:col-span-2">
              Subject, chapter and topic come from the selectors above. Each item accepts prompt,
              concept, difficulty, type (style), questionKind, options + correctOption for MCQs, or
              expectedAnswer + answerHint for short/long answers. Non-MCQ items need a non-empty
              expectedAnswer.
            </p>
            <div className="sm:col-span-2">
              <Button
                className="min-h-11"
                type="submit"
                disabled={!subjectId || !topicId || bulkUpload.isPending}
              >
                <Plus /> Upload questions
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Add a question</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const form = new FormData(formElement);
              const base: Record<string, unknown> = {
                subjectId,
                prompt: String(form.get('prompt') ?? ''),
                concept: String(form.get('concept') ?? ''),
                difficulty: String(form.get('difficulty') ?? 'moderate'),
                type: newStyle,
                questionKind: newKind,
              };
              if (newKind === 'mcq') {
                const options = [1, 2, 3, 4].map((index) =>
                  String(form.get(`option${index}`) ?? ''),
                );
                if (options.some((option) => !option.trim())) {
                  action.fail(new Error('Fill all four options.'));
                  return;
                }
                base.options = options;
                base.correctOption = Number(form.get('correct') ?? 0);
              } else {
                const expectedAnswer = String(form.get('expectedAnswer') ?? '');
                if (!expectedAnswer.trim()) {
                  action.fail(new Error('An expected answer is required for short/long answers.'));
                  return;
                }
                base.expectedAnswer = expectedAnswer;
                base.answerHint = String(form.get('answerHint') ?? '') || null;
              }
              const resolvedChapterId = resolveQuestionScope(
                subjectId,
                chapterId,
                topicId,
                chapters,
                topics,
                action,
              );
              if (!resolvedChapterId) return;
              createQuestion.mutate(
                { ...base, chapterId: resolvedChapterId, topicId },
                {
                  onError: action.fail,
                  onSuccess: () => {
                    action.done('Question added.');
                    formElement.reset();
                    setNewKind('mcq');
                    setNewStyle(DIRECT_STYLE);
                  },
                },
              );
            }}
          >
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              <span className="text-sm text-muted-foreground">Question prompt</span>
              <input name="prompt" required placeholder="Question prompt" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Question kind</span>
              <select
                className={inputClass}
                value={newKind}
                onChange={(event) => setNewKind(event.target.value as QuestionKindValue)}
              >
                {QUESTION_KINDS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Concept</span>
              <input name="concept" placeholder="Concept / topic label" className={inputClass} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Difficulty</span>
              <select name="difficulty" className={inputClass}>
                {DIFFICULTIES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-sm text-muted-foreground">Style</span>
              <select
                name="type"
                className={inputClass}
                value={newStyle}
                onChange={(event) => setNewStyle(normalizeQuestionType(event.target.value))}
              >
                {STYLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            {newKind === 'mcq' ? (
              <>
                {[1, 2, 3, 4].map((index) => (
                  <label key={index} className="flex flex-col gap-1 text-sm">
                    <span className="text-sm text-muted-foreground">Option {index}</span>
                    <input
                      name={`option${index}`}
                      required
                      placeholder={`Option ${index}`}
                      className={inputClass}
                    />
                  </label>
                ))}
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-sm text-muted-foreground">Correct option</span>
                  <select name="correct" className={inputClass}>
                    {[0, 1, 2, 3].map((value) => (
                      <option key={value} value={value}>
                        Option {value + 1}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <>
                <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                  <span className="text-sm text-muted-foreground">Expected answer (required)</span>
                  <textarea name="expectedAnswer" required className={`${inputClass} min-h-24`} />
                </label>
                <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                  <span className="text-sm text-muted-foreground">Answer hint</span>
                  <input name="answerHint" className={inputClass} />
                </label>
              </>
            )}
            <div className="sm:col-span-2">
              <Button
                className="min-h-11"
                type="submit"
                disabled={!subjectId || !chapterId || !topicId}
              >
                <Plus /> Add question
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Questions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
            <p className="text-sm text-muted-foreground">
              {total} question{total === 1 ? '' : 's'} in selected filter. Page {page} of{' '}
              {totalPages}.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={
                  bulkDelete.isPending || total === 0 || (!subjectId && !chapterId && !topicId)
                }
                onClick={() => {
                  const scopeLabel = topicId
                    ? 'selected topic'
                    : chapterId
                      ? 'selected chapter'
                      : subjectId
                        ? 'selected subject'
                        : 'selected filter';
                  if (
                    !window.confirm(
                      `Delete ALL ${total} questions in ${scopeLabel}? This cannot be undone.`,
                    )
                  )
                    return;
                  bulkDelete.mutate(undefined, {
                    onError: action.fail,
                    onSuccess: (res) => {
                      setPage(1);
                      action.done(`${res.deleted ?? 0} questions deleted.`);
                    },
                  });
                }}
              >
                <Trash2 /> Delete all in filter
              </Button>
            </div>
          </div>
          {questions.map((question) => (
            <QuestionRow
              key={question.id}
              question={question}
              chapters={chapters}
              topics={topics}
            />
          ))}
          {questions.length === 0 && (
            <p className="text-sm text-muted-foreground">No questions in this scope.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
