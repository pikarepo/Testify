import { get } from '../lib/api.ts';
import { allPassed, expectArray } from '../lib/checks.ts';
import { runJourney, think } from '../lib/journey.ts';

interface Identified {
  id: string;
}

/**
 * Anonymous discovery traffic: what a visitor sees before enrolling. These are
 * the cheapest endpoints and the ones a public announcement will hammer.
 */
export function publicJourney(): boolean {
  return runJourney('public', () => {
    // Read-only: safe against any target, production included.
    const health = get('/health', { tags: { step: 'health' } });
    const semesters = get<Identified[]>('/api/catalog/semesters', { tags: { step: 'semesters' } });
    const classes = get<Identified[]>('/api/catalog/classes', { tags: { step: 'classes' } });

    const semesterId = semesters.data?.[0]?.id;
    const filtered = semesterId
      ? get(`/api/catalog/classes?semesterId=${semesterId}`, {
          tags: { step: 'classes-by-semester' },
        })
      : null;

    const shapes =
      expectArray(semesters.data, 'semesters is an array') &&
      expectArray(classes.data, 'classes is an array');

    think();

    return allPassed(health, semesters, classes, filtered, shapes);
  });
}
