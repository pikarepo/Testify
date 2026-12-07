"use client";

import {
  catalogService,
  useAllChapters,
  useCatalogMutation,
  useChapters,
  useSubjects,
  useTopics,
} from "app-frontend";
import type { CatalogChapter, CatalogTopic, Subject } from "app-shared";
import Link from "next/link";
import { FolderOpen, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  fieldInput,
  inputClass,
  InlineEditor,
  Row,
  useAdminAction,
} from "./admin-shared";

export function SubjectPanel() {
  const { data: subjects = [] } = useSubjects();
  const { data: allChapters = [], isLoading: chaptersLoading } = useAllChapters();
  const [subjectId, setSubjectId] = useState("");
  const { data: chapters = [] } = useChapters(subjectId || undefined);
  const [chapterId, setChapterId] = useState("");
  const { data: topics = [] } = useTopics({
    chapterId: chapterId || undefined,
    subjectId: subjectId || undefined,
  });
  const [editing, setEditing] = useState<string | null>(null);
  const action = useAdminAction();

  // Open the first subject that actually has chapters (and its first chapter)
  // automatically, so the chapter and topic controls are visible immediately.
  useEffect(() => {
    if (subjectId || chaptersLoading || subjects.length === 0) return;
    const withChapters = subjects.find((subject) =>
      allChapters.some((chapter) => chapter.subjectId === subject.id),
    );
    setSubjectId((withChapters ?? subjects[0]!).id);
  }, [subjects, allChapters, chaptersLoading, subjectId]);
  useEffect(() => {
    if (!chapterId && chapters.length > 0) setChapterId(chapters[0]!.id);
  }, [chapters, chapterId]);

  const createSubject = useCatalogMutation(catalogService.createSubject);
  const updateSubject = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateSubject(input.id, input.patch),
  );
  const deleteSubject = useCatalogMutation(catalogService.deleteSubject);
  const createChapter = useCatalogMutation(catalogService.createChapter);
  const updateChapter = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateChapter(input.id, input.patch),
  );
  const deleteChapter = useCatalogMutation(catalogService.deleteChapter);
  const createTopic = useCatalogMutation(catalogService.createTopic);
  const updateTopic = useCatalogMutation((input: { id: string; patch: Record<string, unknown> }) =>
    catalogService.updateTopic(input.id, input.patch),
  );
  const deleteTopic = useCatalogMutation(catalogService.deleteTopic);
  const activeOptions = [
    { value: "true", label: "Active" },
    { value: "false", label: "Inactive" },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Subjects</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="grid gap-2 sm:grid-cols-[1fr,1fr,2fr,auto]"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              createSubject.mutate(
                {
                  slug: String(form.get("slug") ?? ""),
                  name: String(form.get("name") ?? ""),
                  description: String(form.get("description") ?? ""),
                },
                { onError: action.fail, onSuccess: () => action.done("Subject created.") },
              );
              event.currentTarget.reset();
            }}
          >
            <input name="slug" required placeholder="mathematics" className={inputClass} />
            <input name="name" required placeholder="Mathematics" className={inputClass} />
            <input name="description" placeholder="Description" className={inputClass} />
            <Button type="submit">
              <Plus /> Add
            </Button>
          </form>
          <div className="space-y-2">
            {subjects.map((subject) =>
              editing === subject.id ? (
                <InlineEditor
                  key={subject.id}
                  fields={[
                    { name: "slug", label: "Slug" },
                    { name: "name", label: "Name" },
                    { name: "description", label: "Description" },
                    { name: "isActive", label: "Status", options: activeOptions },
                  ]}
                  initial={{
                    slug: subject.slug,
                    name: subject.name,
                    description: subject.description,
                    isActive: String(subject.isActive),
                  }}
                  onSave={(values) =>
                    updateSubject.mutate(
                      {
                        id: subject.id,
                        patch: {
                          slug: values.slug,
                          name: values.name,
                          description: values.description,
                          isActive: values.isActive === "true",
                        },
                      },
                      {
                        onError: action.fail,
                        onSuccess: () => {
                          setEditing(null);
                          action.done("Subject updated.");
                        },
                      },
                    )
                  }
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <Row key={subject.id}>
                  <button
                    type="button"
                    className={`min-h-11 text-sm font-medium ${subjectId === subject.id ? "text-primary" : ""}`}
                    onClick={() => setSubjectId(subject.id)}
                  >
                    {subject.name}{" "}
                    <span className="text-sm text-muted-foreground">({subject.slug})</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <Button size="icon" variant="ghost" onClick={() => setEditing(subject.id)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => deleteSubject.mutate(subject.id, { onError: action.fail })}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </Row>
              ),
            )}
            {subjects.length === 0 && (
              <p className="text-sm text-muted-foreground">No subjects yet.</p>
            )}
          </div>
        </CardContent>
      </Card>

      {subjectId && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Chapters</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  createChapter.mutate(
                    {
                      subjectId,
                      title: String(form.get("title") ?? ""),
                      description: String(form.get("description") ?? ""),
                      position: Number(form.get("position") ?? 0),
                      weightPercent: Number(form.get("weight") ?? 0),
                    },
                    { onError: action.fail, onSuccess: () => action.done("Chapter created.") },
                  );
                  event.currentTarget.reset();
                }}
              >
                <input name="title" required placeholder="Chapter title" className={inputClass} />
                <input name="description" placeholder="Description" className={inputClass} />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    name="position"
                    type="number"
                    min="0"
                    defaultValue="0"
                    placeholder="Order"
                    className={inputClass}
                  />
                  <input
                    name="weight"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    required
                    placeholder="Weight %"
                    className={inputClass}
                  />
                </div>
                <Button size="sm" type="submit">
                  <Plus /> Add chapter
                </Button>
              </form>
              <div className="space-y-2">
                {chapters.map((chapter) =>
                  editing === chapter.id ? (
                    <InlineEditor
                      key={chapter.id}
                      fields={[
                        { name: "title", label: "Title" },
                        { name: "description", label: "Description" },
                        { name: "position", label: "Order", type: "number" },
                        { name: "weightPercent", label: "Weight %", type: "number" },
                      ]}
                      initial={{
                        title: chapter.title,
                        description: chapter.description,
                        position: String(chapter.position),
                        weightPercent: String(chapter.weightPercent),
                      }}
                      onSave={(values) =>
                        updateChapter.mutate(
                          {
                            id: chapter.id,
                            patch: {
                              title: values.title,
                              description: values.description,
                              position: Number(values.position),
                              weightPercent: Number(values.weightPercent),
                            },
                          },
                          {
                            onError: action.fail,
                            onSuccess: () => {
                              setEditing(null);
                              action.done("Chapter updated.");
                            },
                          },
                        )
                      }
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <Row key={chapter.id}>
                      <button
                        type="button"
                        className={`min-h-11 text-sm ${chapterId === chapter.id ? "text-primary" : ""}`}
                        onClick={() => setChapterId(chapter.id)}
                      >
                        {chapter.title}
                      </button>
                      <div className="flex items-center gap-2">
                        <Badge variant="muted">{chapter.weightPercent}%</Badge>
                        <Link
                          href={`/admin/content?subject=${encodeURIComponent(subjectId)}&chapter=${encodeURIComponent(chapter.id)}`}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-primary hover:bg-primary-soft sm:min-h-9"
                        >
                          <FolderOpen className="size-4" /> Manage content
                        </Link>
                        <Button size="icon" variant="ghost" onClick={() => setEditing(chapter.id)}>
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => deleteChapter.mutate(chapter.id, { onError: action.fail })}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </Row>
                  ),
                )}
              </div>
            </CardContent>
          </Card>

          {chapterId && (
            <Card>
              <CardHeader>
                <CardTitle>Topics in this chapter</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    createTopic.mutate(
                      {
                        chapterId,
                        title: String(form.get("title") ?? ""),
                        description: String(form.get("description") ?? ""),
                        position: Number(form.get("position") ?? 0),
                        weightPercent: Number(form.get("weight") ?? 0),
                      },
                      { onError: action.fail, onSuccess: () => action.done("Topic created.") },
                    );
                    event.currentTarget.reset();
                  }}
                >
                  <input name="title" required placeholder="Topic title" className={inputClass} />
                  <input name="description" placeholder="Description" className={inputClass} />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      name="position"
                      type="number"
                      min="0"
                      defaultValue="0"
                      placeholder="Order"
                      className={inputClass}
                    />
                    <input
                      name="weight"
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      required
                      placeholder="Weight %"
                      className={inputClass}
                    />
                  </div>
                  <Button size="sm" type="submit">
                    <Plus /> Add topic
                  </Button>
                </form>
                <div className="space-y-2">
                  {topics.map((topic) =>
                    editing === topic.id ? (
                      <InlineEditor
                        key={topic.id}
                        fields={[
                          { name: "title", label: "Title" },
                          { name: "description", label: "Description" },
                          { name: "position", label: "Order", type: "number" },
                          { name: "weightPercent", label: "Weight %", type: "number" },
                        ]}
                        initial={{
                          title: topic.title,
                          description: topic.description,
                          position: String(topic.position),
                          weightPercent: String(topic.weightPercent),
                        }}
                        onSave={(values) =>
                          updateTopic.mutate(
                            {
                              id: topic.id,
                              patch: {
                                title: values.title,
                                description: values.description,
                                position: Number(values.position),
                                weightPercent: Number(values.weightPercent),
                              },
                            },
                            {
                              onError: action.fail,
                              onSuccess: () => {
                                setEditing(null);
                                action.done("Topic updated.");
                              },
                            },
                          )
                        }
                        onCancel={() => setEditing(null)}
                      />
                    ) : (
                      <Row key={topic.id}>
                        <span className="text-sm">{topic.title}</span>
                        <div className="flex items-center gap-2">
                          <Badge variant="muted">{topic.weightPercent}%</Badge>
                          <Button size="icon" variant="ghost" onClick={() => setEditing(topic.id)}>
                            <Pencil className="size-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => deleteTopic.mutate(topic.id, { onError: action.fail })}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </Row>
                    ),
                  )}
                </div>
                <p className="text-sm text-muted-foreground">
                  Whole-subject quiz weight = chapter weight × topic weight. Chapter quizzes use
                  topic weight alone.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
