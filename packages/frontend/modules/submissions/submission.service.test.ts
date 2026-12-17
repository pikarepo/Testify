import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { http } from '../../lib';
import { submissionService } from './submission.service';

const original = {
  get: http.get,
  post: http.post,
  patch: http.patch,
  delete: http.delete,
  upload: http.upload,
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
    return null;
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
});

afterEach(() => {
  Object.assign(http, original);
});

function formAt(index: number): FormData {
  const body = calls[index]?.body;
  if (!(body instanceof FormData)) throw new Error(`call ${index} did not upload a form`);
  return body;
}

describe('submission service', () => {
  test('reads the current student submission', async () => {
    const controller = new AbortController();
    await submissionService.mine('assignment/1', { signal: controller.signal });

    expect(calls[0]?.url).toBe('/submissions/assignments/assignment%2F1/mine');
    expect(calls[0]?.options).toEqual({ signal: controller.signal });
  });

  test('uploads a page and only sends a password when one is provided', async () => {
    const file = new File(['image'], 'page.png');

    await submissionService.uploadPage('assignment-1', file, 'secret');
    await submissionService.uploadPage('assignment-1', file, '');
    await submissionService.uploadPage('assignment-1', file);

    expect(formAt(0).get('password')).toBe('secret');
    expect(formAt(1).get('password')).toBeNull();
    expect(formAt(2).get('password')).toBeNull();
    expect(formAt(0).get('file')).toBeInstanceOf(File);
  });

  test('deletes an encoded page with an optional password body and reads the assignment list', async () => {
    await submissionService.deletePage('assignment-1', 'page/1', 'secret');
    await submissionService.deletePage('assignment-1', 'page/2');
    await submissionService.listForAssignment('assignment-1');

    expect(calls[0]).toMatchObject({
      method: 'DELETE',
      url: '/submissions/assignments/assignment-1/pages/page%2F1',
      body: { password: 'secret' },
    });
    expect(calls[1]).toMatchObject({
      method: 'DELETE',
      url: '/submissions/assignments/assignment-1/pages/page%2F2',
      body: { password: undefined },
    });
    expect(calls[2]).toMatchObject({
      method: 'GET',
      url: '/submissions/assignments/assignment-1',
    });
  });

  test('deletes a file assignment upload with the password in the JSON body, not the URL', async () => {
    await submissionService.deleteFile('assignment-1', 'secret');

    expect(calls[0]).toMatchObject({
      method: 'DELETE',
      url: '/submissions/assignments/assignment-1/file',
      body: { password: 'secret' },
    });
  });

  test('submits the paper with an optional password', async () => {
    await submissionService.submit('assignment-1', 'secret');
    await submissionService.submit('assignment-1');

    expect(calls[0]?.url).toBe('/submissions/assignments/assignment-1/submit');
    expect(calls[0]?.body).toEqual({ password: 'secret' });
    expect(calls[1]?.body).toEqual({ password: undefined });
  });

  test('deletes an admin-reviewed submission by encoded id', async () => {
    await submissionService.deleteForAdmin('submission/1');

    expect(calls[0]).toMatchObject({
      method: 'DELETE',
      url: '/submissions/submission%2F1',
    });
  });

  test('reads one submission and saves annotations', async () => {
    await submissionService.getForAdmin('submission/1');
    await submissionService.saveAnnotations('page/1', {
      strokes: [],
      highlights: [],
      texts: [],
    } as never);

    expect(calls[0]?.url).toBe('/submissions/submission%2F1');
    expect(calls[1]).toMatchObject({
      method: 'PATCH',
      url: '/submissions/pages/page%2F1/annotations',
    });
  });
});
