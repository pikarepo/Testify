'use client';

import {
  catalogService,
  useCatalogMutation,
  useClasses,
  useSemesters,
  useSubjects,
} from 'app-frontend';
import type { ClassRoom, Id, Subject } from 'app-shared';
import { Check, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { fieldInput, InlineEditor, inputClass, Row, useAdminAction } from './admin-shared';

function ClassSubjectsRow({ classRoom, subjects }: { classRoom: ClassRoom; subjects: Subject[] }) {
  const { data: assigned = [] } = useSubjects(classRoom.id);
  const assignedIds = new Set(assigned.map((subject) => subject.id));
  const action = useAdminAction();
  const assign = useCatalogMutation((input: { subjectId: Id; classId: Id }) =>
    catalogService.assignSubject(input.subjectId, input.classId),
  );
  const unassign = useCatalogMutation((input: { subjectId: Id; classId: Id }) =>
    catalogService.unassignSubject(input.subjectId, input.classId),
  );

  return (
    <div className="space-y-2 rounded-lg border border-border px-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{classRoom.name}</span>
        <Badge variant="muted">{classRoom.code}</Badge>
        <span className="text-sm text-muted-foreground">
          {assigned.length} of {subjects.length} subjects
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {subjects.map((subject) => {
          const active = assignedIds.has(subject.id);
          const input = { subjectId: subject.id, classId: classRoom.id };
          return (
            <Button
              key={subject.id}
              className="min-h-11"
              size="sm"
              variant={active ? 'default' : 'outline'}
              disabled={assign.isPending || unassign.isPending}
              onClick={() => {
                if (active) {
                  unassign.mutate(input, {
                    onError: action.fail,
                    onSuccess: () => action.done(`Removed ${subject.name} from ${classRoom.name}.`),
                  });
                } else {
                  assign.mutate(input, {
                    onError: action.fail,
                    onSuccess: () => action.done(`Assigned ${subject.name} to ${classRoom.name}.`),
                  });
                }
              }}
            >
              {active ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
              {subject.name}
            </Button>
          );
        })}
        {subjects.length === 0 && (
          <p className="text-sm text-muted-foreground">Create a subject first.</p>
        )}
      </div>
    </div>
  );
}

export function SetupPanel() {
  const { data: semesters = [] } = useSemesters();
  const { data: classes = [] } = useClasses();
  const { data: subjects = [] } = useSubjects();
  const [editing, setEditing] = useState<string | null>(null);
  const action = useAdminAction();

  const createSemester = useCatalogMutation(catalogService.createSemester);
  const updateSemester = useCatalogMutation((input: { id: Id; patch: Record<string, unknown> }) =>
    catalogService.updateSemester(input.id, input.patch),
  );
  const deleteSemester = useCatalogMutation(catalogService.deleteSemester);
  const createClass = useCatalogMutation(catalogService.createClass);
  const updateClass = useCatalogMutation((input: { id: Id; patch: Record<string, unknown> }) =>
    catalogService.updateClass(input.id, input.patch),
  );
  const deleteClass = useCatalogMutation(catalogService.deleteClass);
  const semesterOptions = [
    { value: '', label: 'No semester' },
    ...semesters.map((semester) => ({ value: semester.id, label: semester.name })),
  ];
  const activeOptions = [
    { value: 'true', label: 'Active' },
    { value: 'false', label: 'Inactive' },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Semesters &amp; classes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              createSemester.mutate(
                {
                  code: String(form.get('code') ?? ''),
                  name: String(form.get('name') ?? ''),
                  startsOn: String(form.get('startsOn') ?? '') || undefined,
                  endsOn: String(form.get('endsOn') ?? '') || undefined,
                },
                {
                  onError: action.fail,
                  onSuccess: () => action.done('Semester created.'),
                },
              );
              event.currentTarget.reset();
            }}
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input name="code" required placeholder="fall-2026" className={inputClass} />
              <input name="name" required placeholder="Fall 2026" className={inputClass} />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input name="startsOn" type="date" className={inputClass} />
              <input name="endsOn" type="date" className={inputClass} />
            </div>
            <Button size="sm" type="submit">
              <Plus /> Add semester
            </Button>
          </form>

          <div className="space-y-2">
            {semesters.map((semester) =>
              editing === semester.id ? (
                <InlineEditor
                  key={semester.id}
                  fields={[
                    { name: 'code', label: 'Code' },
                    { name: 'name', label: 'Name' },
                    { name: 'startsOn', label: 'Starts', type: 'date' },
                    { name: 'endsOn', label: 'Ends', type: 'date' },
                    { name: 'isActive', label: 'Status', options: activeOptions },
                  ]}
                  initial={{
                    code: semester.code,
                    name: semester.name,
                    startsOn: semester.startsOn ? semester.startsOn.toISOString().slice(0, 10) : '',
                    endsOn: semester.endsOn ? semester.endsOn.toISOString().slice(0, 10) : '',
                    isActive: String(semester.isActive),
                  }}
                  onSave={(values) => {
                    updateSemester.mutate(
                      {
                        id: semester.id,
                        patch: {
                          code: values.code,
                          name: values.name,
                          startsOn: values.startsOn || null,
                          endsOn: values.endsOn || null,
                          isActive: values.isActive === 'true',
                        },
                      },
                      {
                        onError: action.fail,
                        onSuccess: () => {
                          setEditing(null);
                          action.done('Semester updated.');
                        },
                      },
                    );
                  }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <Row key={semester.id}>
                  <span className="text-sm font-medium">{semester.name}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="muted">{semester.code}</Badge>
                    <Button size="icon" variant="ghost" onClick={() => setEditing(semester.id)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => deleteSemester.mutate(semester.id, { onError: action.fail })}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </Row>
              ),
            )}
            {semesters.length === 0 && (
              <p className="text-sm text-muted-foreground">No semesters yet.</p>
            )}
          </div>

          <form
            className="space-y-2 border-t border-border pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const semesterId = String(form.get('semesterId') ?? '');
              if (!semesterId) {
                action.fail(new Error('Choose a semester first.'));
                return;
              }
              createClass.mutate(
                {
                  code: String(form.get('code') ?? ''),
                  name: String(form.get('name') ?? ''),
                  semesterId,
                },
                {
                  onError: action.fail,
                  onSuccess: () => action.done('Class created.'),
                },
              );
              event.currentTarget.reset();
            }}
          >
            <select name="semesterId" className={inputClass} required>
              <option value="">Select semester</option>
              {semesters.map((semester) => (
                <option key={semester.id} value={semester.id}>
                  {semester.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input name="code" required placeholder="bscs-1a" className={inputClass} />
              <input name="name" required placeholder="BSCS 1A" className={inputClass} />
            </div>
            <Button size="sm" type="submit">
              <Plus /> Add class
            </Button>
          </form>

          <div className="space-y-2">
            {classes.map((item) =>
              editing === item.id ? (
                <InlineEditor
                  key={item.id}
                  fields={[
                    { name: 'code', label: 'Code' },
                    { name: 'name', label: 'Name' },
                    { name: 'semesterId', label: 'Semester', options: semesterOptions.slice(1) },
                    { name: 'isActive', label: 'Status', options: activeOptions },
                  ]}
                  initial={{
                    code: item.code,
                    name: item.name,
                    semesterId: item.semesterId,
                    isActive: String(item.isActive),
                  }}
                  onSave={(values) => {
                    updateClass.mutate(
                      {
                        id: item.id,
                        patch: {
                          code: values.code,
                          name: values.name,
                          semesterId: values.semesterId,
                          isActive: values.isActive === 'true',
                        },
                      },
                      {
                        onError: action.fail,
                        onSuccess: () => {
                          setEditing(null);
                          action.done('Class updated.');
                        },
                      },
                    );
                  }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <Row key={item.id}>
                  <span className="text-sm">{item.name}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="muted">{item.code}</Badge>
                    <Button size="icon" variant="ghost" onClick={() => setEditing(item.id)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => deleteClass.mutate(item.id, { onError: action.fail })}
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

      <Card>
        <CardHeader>
          <CardTitle>Assign subjects to classes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Click a subject to toggle it for a class. Students inherit their class&apos;s subjects.
          </p>
          <div className="space-y-2">
            {classes.map((classRoom) => (
              <ClassSubjectsRow key={classRoom.id} classRoom={classRoom} subjects={subjects} />
            ))}
            {classes.length === 0 && (
              <p className="text-sm text-muted-foreground">Create a class first.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
