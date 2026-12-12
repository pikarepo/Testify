import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { http } from '../../lib';
import { catalogService } from './catalog.service';

const original = {
  get: http.get,
  post: http.post,
  patch: http.patch,
  delete: http.delete,
  upload: http.upload,
  download: http.download,
};

interface CapturedCall {
  method: string;
  url: string;
  body?: unknown;
  options?: unknown;
}

let calls: CapturedCall[] = [];

beforeEach(() => {
  calls = [];
  http.get = (async (url: string, options?: unknown) => {
    calls.push({ method: 'GET', url, options });
    return [];
  }) as typeof http.get;
  http.post = (async (url: string, body?: unknown) => {
    calls.push({ method: 'POST', url, body });
    return {};
  }) as typeof http.post;
  http.patch = (async (url: string, body?: unknown) => {
    calls.push({ method: 'PATCH', url, body });
    return {};
  }) as typeof http.patch;
  http.delete = (async (url: string, body?: unknown) => {
    calls.push({ method: 'DELETE', url, body });
    return null;
  }) as typeof http.delete;
  http.upload = (async (url: string, body: FormData) => {
    calls.push({ method: 'UPLOAD', url, body });
    return {};
  }) as typeof http.upload;
  http.download = (async (url: string) => {
    calls.push({ method: 'DOWNLOAD', url });
    return new Blob([]);
  }) as typeof http.download;
});

afterEach(() => {
  Object.assign(http, original);
});

function formAt(index: number): FormData {
  const body = calls[index]?.body;
  if (!(body instanceof FormData)) throw new Error(`call ${index} did not upload a form`);
  return body;
}

describe('catalog query serialization', () => {
  test('omits empty filters and includes only populated ones', async () => {
    await catalogService.listClasses();
    await catalogService.listClasses('class-1');
    await catalogService.listMidterms({ semesterId: 'sem-1', classId: '' });
    await catalogService.listSubjects('class-1');
    await catalogService.listChapters('subject-1');
    await catalogService.listTopics({ chapterId: 'chapter-1' });
    await catalogService.listMyAssignments('midterm-1');

    expect(calls.map((call) => call.url)).toEqual([
      '/catalog/classes',
      '/catalog/classes?semesterId=class-1',
      '/catalog/midterms?semesterId=sem-1',
      '/catalog/subjects?classId=class-1',
      '/catalog/chapters?subjectId=subject-1',
      '/catalog/topics?chapterId=chapter-1',
      '/catalog/assignments/mine?midtermId=midterm-1',
    ]);
  });

  test('serializes question arrays as CSV and keeps numeric paging', async () => {
    await catalogService.listQuestions({
      subjectId: 'subject-1',
      questionKinds: ['mcq', 'short_answer'],
      types: ['conceptual', 'scenario'],
      difficultyMode: 'mixed',
      limit: 25,
      offset: 50,
      includeTotal: false,
    });
    await catalogService.listQuestions({
      questionKinds: [],
      types: [],
      includeTotal: true,
    });

    const first = new URLSearchParams(calls[0]?.url.split('?')[1]);
    expect(first.get('subjectId')).toBe('subject-1');
    expect(first.get('questionKinds')).toBe('mcq,short_answer');
    expect(first.get('types')).toBe('conceptual,scenario');
    expect(first.get('difficultyMode')).toBe('mixed');
    expect(first.get('limit')).toBe('25');
    expect(first.get('offset')).toBe('50');
    expect(first.get('includeTotal')).toBe('false');

    const second = new URLSearchParams(calls[1]?.url.split('?')[1]);
    expect(second.get('questionKinds')).toBeNull();
    expect(second.get('types')).toBeNull();
    expect(second.get('includeTotal')).toBe('true');
  });

  test('sends the delete confirmation and optional scope', async () => {
    await catalogService.deleteQuestions({
      subjectId: 'subject-1',
      chapterId: 'chapter-1',
      confirm: 'DELETE',
    });
    await catalogService.deleteQuestions({ confirm: 'DELETE' });

    expect(calls[0]?.url).toBe(
      '/catalog/questions?subjectId=subject-1&chapterId=chapter-1&confirm=DELETE',
    );
    expect(calls[1]?.url).toBe('/catalog/questions?confirm=DELETE');
  });
});

describe('catalog writes', () => {
  test('posts question scope to the expected routes', async () => {
    await catalogService.createQuestion({ prompt: 'Q' });
    await catalogService.updateQuestion('q/1', { prompt: 'Q2' });
    await catalogService.deleteQuestion('q/2');

    expect(calls[0]).toMatchObject({ method: 'POST', url: '/catalog/questions' });
    expect(calls[1]).toMatchObject({ method: 'PATCH', url: '/catalog/questions/q/1' });
    expect(calls[2]).toMatchObject({ method: 'DELETE', url: '/catalog/questions/q/2' });
  });

  test('uploads a zip with an explicit title or the file name by default', async () => {
    const named = new File(['zip'], 'notes.pdf');
    const fallback = new File(['zip'], 'fallback.zip');

    await catalogService.uploadZip('chapter-1', named, '  Week 1  ');
    await catalogService.uploadZip('chapter-1', fallback);

    expect(calls[0]?.url).toBe('/catalog/chapters/chapter-1/content/zip');
    expect(formAt(0).get('title')).toBe('Week 1');
    expect(formAt(1).get('title')).toBe('fallback.zip');
  });

  test('uploads assets to the question and content routes', async () => {
    const file = new File(['x'], 'diagram.png');

    await catalogService.uploadQuestionAsset('q1', 'image', file);
    await catalogService.uploadPdf('chapter-1', 'Notes', file);
    await catalogService.uploadImage('chapter-1', 'Diagram', file);

    expect(calls.map((call) => call.url)).toEqual([
      '/catalog/questions/q1/image',
      '/catalog/chapters/chapter-1/content',
      '/catalog/chapters/chapter-1/content/image',
    ]);
    expect(formAt(1).get('title')).toBe('Notes');
    expect(formAt(2).get('title')).toBe('Diagram');
  });
});

describe('catalog reads and links', () => {
  test('builds content, download and assignment routes', async () => {
    await catalogService.listContent('chapter-1');
    await catalogService.downloadContent('content-1');
    await catalogService.createLinkContent('chapter-1', { url: 'https://example.com' });
    await catalogService.deleteContent('content-1');
    await catalogService.listAssignments();
    await catalogService.listMyAssignments();
    await catalogService.listBlocked();

    expect(calls.map((call) => call.url)).toEqual([
      '/catalog/chapters/chapter-1/content',
      '/catalog/content/content-1/download',
      '/catalog/chapters/chapter-1/content/link',
      '/catalog/content/content-1',
      '/catalog/assignments',
      '/catalog/assignments/mine',
      '/auth/users/blocked',
    ]);
    expect(calls[2]?.body).toEqual({ url: 'https://example.com' });
  });

  test('assigns and unassigns a subject', async () => {
    await catalogService.assignSubject('subject-1', 'class-1');
    await catalogService.unassignSubject('subject-1', 'class-1');

    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: '/catalog/subjects/subject-1/assign',
      body: { classId: 'class-1' },
    });
    expect(calls[1]).toMatchObject({
      method: 'DELETE',
      url: '/catalog/subjects/subject-1/assign/class-1',
    });
  });

  test('blocks and unblocks a user', async () => {
    await catalogService.setBlocked('user-1', true, 'spam');
    await catalogService.setBlocked('user-1', false);

    expect(calls.map((call) => call.body)).toEqual([
      { blocked: true, reason: 'spam' },
      { blocked: false, reason: undefined },
    ]);
  });
});
