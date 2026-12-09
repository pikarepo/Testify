'use client';

import {
  catalogService,
  useCatalogMutation,
  useClasses,
  useMidterms,
  useSemesters,
  useSubjects,
} from 'app-frontend';
import type { Midterm, Subject } from 'app-shared';
import { Check, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { fieldInput, InlineEditor, inputClass, Row, useAdminAction } from './admin-shared';

// Sample body of the bulk-import editor. Subject and midterm are not part of
// it: they are filled from the filters above by buildImportTemplate(), so
// loading the template can never invent an unrelated subject.
const IMPORT_TEMPLATE = {
  subject: {
    slug: '',
    name: '',
    description: '',
  },
  chapters: [
    {
      title: 'Chapter 1',
      description: '',
      position: 0,
      weightPercent: 100,
      topics: [
        {
          title: 'Topic 1',
          description: '',
          position: 0,
          weightPercent: 100,
          questions: [
            {
              prompt: 'What is the unit of electric current?',
              concept: 'Current',
              difficulty: 'easy',
              type: 'conceptual',
              questionKind: 'mcq',
              options: ['Volt', 'Ampere', 'Ohm', 'Watt'],
              correctOption: 1,
              position: 0,
            },
            {
              prompt: 'State the SI unit of electric current in one word.',
              concept: 'Current',
              difficulty: 'moderate',
              type: 'application',
              questionKind: 'short_answer',
              expectedAnswer: 'Ampere',
              answerHint: 'It is named after the French physicist André-Marie Ampère.',
              position: 1,
            },
          ],
        },
      ],
    },
  ],
};
function buildImportTemplate(
  subject?: { slug: string; name: string; description?: string },
  midterm?: { code: string; name: string },
) {
  return {
    ...IMPORT_TEMPLATE,
    subject: subject
      ? { slug: subject.slug, name: subject.name, description: subject.description ?? '' }
      : IMPORT_TEMPLATE.subject,
    ...(midterm
      ? { midterm: { code: midterm.code, name: midterm.name, position: 0, isActive: true } }
      : {}),
  };
}

export function ImportPanel() {
  const { data: semesters = [] } = useSemesters();
  const [semesterId, setSemesterId] = useState('');
  const { data: classes = [] } = useClasses(semesterId || undefined);
  const [classId, setClassId] = useState('');
  const { data: subjects = [] } = useSubjects(classId || undefined);
  const [subjectId, setSubjectId] = useState('');
  const { data: midterms = [] } = useMidterms({
    semesterId: semesterId || undefined,
    classId: classId || undefined,
  });
  const [midtermId, setMidtermId] = useState('');
  const [jsonText, setJsonText] = useState(() => JSON.stringify(buildImportTemplate(), null, 2));
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const selectedSubject = subjects.find((subject) => subject.id === subjectId);
  const selectedMidterm = midterms.find((midterm) => midterm.id === midtermId);
  const loadTemplate = () =>
    setJsonText(JSON.stringify(buildImportTemplate(selectedSubject, selectedMidterm), null, 2));
  const action = useAdminAction();
  const importCatalog = useCatalogMutation((payload: Record<string, unknown>) =>
    catalogService.importCatalog(payload),
  );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Bulk catalog import (transactional)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Select existing scope IDs (optional) and paste JSON. The API runs the import in one DB
            transaction via
            <code className="mx-1 rounded bg-muted px-1 py-0.5">import_catalog_bulk</code>. If any
            row fails, nothing is committed. Re-importing the same chapter/topic titles reuses them
            and adds new questions (incremental).
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <select
              className={inputClass}
              value={semesterId}
              onChange={(e) => {
                setSemesterId(e.target.value);
                setClassId('');
                setSubjectId('');
                setMidtermId('');
              }}
            >
              <option value="">Semester (optional)</option>
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className={inputClass}
              value={classId}
              onChange={(e) => {
                setClassId(e.target.value);
                setSubjectId('');
                setMidtermId('');
              }}
              disabled={!semesterId}
            >
              <option value="">Class (optional)</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              className={inputClass}
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
            >
              <option value="">Subject (optional)</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              className={inputClass}
              value={midtermId}
              onChange={(e) => setMidtermId(e.target.value)}
              disabled={!semesterId}
            >
              <option value="">Midterm (optional)</option>
              {midterms.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={loadTemplate}>
              Load template
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const blob = new Blob([jsonText], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = 'catalog-import.json';
                a.click();
                URL.revokeObjectURL(a.href);
              }}
            >
              Download JSON
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Loading the template fills <code>subject</code> (and <code>midterm</code>) from the
            filters above. With no subject selected those fields stay empty and the import is
            rejected, instead of silently creating a subject.
          </p>
          <textarea
            className={`${inputClass} min-h-[min(320px,45vh)] font-mono text-sm`}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            spellCheck={false}
          />
          <p className="text-sm text-muted-foreground">
            The template includes one MCQ (<code>questionKind: &quot;mcq&quot;</code> with four{' '}
            <code>options</code> and a <code>correctOption</code> index) and one short-answer
            example (<code>questionKind: &quot;short_answer&quot;</code> with{' '}
            <code>expectedAnswer</code> and <code>answerHint</code>).
          </p>
          <div className="flex gap-2">
            <Button
              disabled={importCatalog.isPending}
              onClick={() => {
                try {
                  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
                  if (semesterId) parsed.semesterId = semesterId;
                  if (classId) parsed.classId = classId;
                  // The selected scope wins; drop any subject/midterm still in the
                  // pasted JSON so it cannot create a second, unrelated subject.
                  if (subjectId) {
                    parsed.subjectId = subjectId;
                    delete parsed.subject;
                  }
                  if (midtermId) {
                    parsed.midtermId = midtermId;
                    delete parsed.midterm;
                  }
                  setResult(null);
                  importCatalog.mutate(parsed, {
                    onError: action.fail,
                    onSuccess: (res) => {
                      setResult(res);
                      action.done('Catalog imported.');
                    },
                  });
                } catch (e) {
                  action.fail(e instanceof Error ? e.message : 'Invalid JSON');
                }
              }}
            >
              <Plus /> {importCatalog.isPending ? 'Importing...' : 'Import JSON'}
            </Button>
          </div>
          {result && (
            <pre className="overflow-auto rounded-lg bg-muted p-3 text-xs sm:text-sm">
              {JSON.stringify(result, null, 2)}
            </pre>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Template notes</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground space-y-2">
          <p>
            <strong>Endpoint:</strong> <code>POST /api/catalog/import</code> (admin, JSON body).
          </p>
          <p>
            <strong>Required:</strong> <code>subjectId</code> or <code>subject.slug+name</code>, and{' '}
            <code>chapters[]</code>.
          </p>
          <p>
            <strong>Question kinds:</strong> every question sets <code>questionKind</code>.{' '}
            <code>mcq</code> needs exactly four <code>options</code> plus <code>correctOption</code>{' '}
            (0-3); <code>short_answer</code> and <code>long_answer</code> need a non-empty{' '}
            <code>expectedAnswer</code> and may include <code>answerHint</code>. The template above
            has one MCQ and one short-answer example using these fields.
          </p>
          <p>
            <strong>Incremental:</strong> existing chapter/topic titles (same subject/chapter,
            case-insensitive) are reused; questions are inserted as new rows. Run again with 500
            more questions in the same topic/chapter.
          </p>
          <p>
            <strong>Midterm:</strong> pass <code>midtermId</code> or <code>midterm.code+name</code>;
            imported chapters/subject are linked through <code>public.midterms</code>,{' '}
            <code>midterm_subjects</code> and <code>midterm_chapters</code>.
          </p>
          <p>
            <strong>Transaction:</strong> DB function <code>import_catalog_bulk</code> runs in a
            single PostgreSQL function transaction; validation/constraint errors roll back
            everything.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
