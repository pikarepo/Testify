import { get } from '../lib/api.ts';
import { guestHeaders } from '../lib/auth.ts';
import { allPassed, expectArray, expectObject } from '../lib/checks.ts';
import { fixtures } from '../lib/dataset.ts';
import { runJourney, think } from '../lib/journey.ts';

interface Identified {
  id: string;
}

interface PracticeResult {
  questions?: unknown[];
}

interface Blueprint {
  [key: string]: unknown;
}

/**
 * Guest learning traffic: no account, class access proven per request with
 * `X-Class-Enrollment-Code`.
 *
 * The verify endpoint is intentionally NOT called here. `/api/enrollment/verify`
 * consumes one use of the code and is IP-limited to a handful of attempts per
 * minute; class-scoped reads re-validate the code without consuming it.
 */
export function guestJourney(): boolean {
  return runJourney('guest', () => {
    const headers = guestHeaders();
    const ids = fixtures();

    const blueprint = get<Blueprint>('/api/quiz/blueprint', {
      headers,
      tags: { step: 'blueprint' },
    });
    const practice = get<PracticeResult>('/api/quiz/practice?count=10', {
      headers,
      tags: { step: 'practice' },
    });
    const subjects = get<Identified[]>('/api/catalog/subjects', {
      headers,
      tags: { step: 'subjects' },
    });
    const questions = get<Identified[]>('/api/catalog/questions', {
      headers,
      tags: { step: 'questions' },
    });
    const assignments = get<Identified[]>('/api/catalog/assignments/mine', {
      headers,
      tags: { step: 'assignments' },
    });
    const midterms = get<Identified[]>('/api/catalog/midterms', {
      headers,
      tags: { step: 'midterms' },
    });

    // Optional, fixture-scoped reads so a placeholder dataset still runs.
    const chapters = ids.subjectId
      ? get<Identified[]>(`/api/catalog/chapters?subjectId=${ids.subjectId}`, {
          headers,
          tags: { step: 'chapters' },
        })
      : null;
    const tree = ids.subjectId
      ? get<Record<string, unknown>>(`/api/catalog/subjects/${ids.subjectId}/tree`, {
          headers,
          tags: { step: 'subject-tree' },
        })
      : null;
    const topics = ids.chapterId
      ? get<Identified[]>(`/api/catalog/topics?chapterId=${ids.chapterId}`, {
          headers,
          tags: { step: 'topics' },
        })
      : null;
    const content = ids.chapterId
      ? get<Identified[]>(`/api/catalog/chapters/${ids.chapterId}/content`, {
          headers,
          tags: { step: 'content' },
        })
      : null;

    const shapes =
      expectObject(blueprint.data, 'blueprint is an object') &&
      expectObject(practice.data, 'practice result is an object') &&
      expectArray(practice.data?.questions, 'practice returns questions') &&
      expectArray(subjects.data, 'subjects is an array') &&
      expectArray(questions.data, 'questions is an array') &&
      expectArray(assignments.data, 'assignments is an array') &&
      expectArray(midterms.data, 'midterms is an array') &&
      (tree === null || expectObject(tree.data, 'subject tree is an object'));

    think();

    return allPassed(
      blueprint,
      practice,
      subjects,
      questions,
      assignments,
      midterms,
      chapters,
      tree,
      topics,
      content,
      shapes,
    );
  });
}
