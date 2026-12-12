import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { http } from '../../lib';
import { enrollmentService } from './enrollment.service';

const original = {
  get: http.get,
  post: http.post,
  patch: http.patch,
  delete: http.delete,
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
  http.delete = (async (url: string) => {
    calls.push({ method: 'DELETE', url });
    return null;
  }) as typeof http.delete;
});

afterEach(() => {
  Object.assign(http, original);
});

describe('enrollment service', () => {
  test('posts guest verification and signed-in join payloads', async () => {
    await enrollmentService.verify('CODE-1');
    await enrollmentService.joinClass(' CODE-2 ');

    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: '/enrollment/verify',
      body: { code: 'CODE-1' },
    });
    expect(calls[1]).toMatchObject({
      method: 'POST',
      url: '/enrollment/join',
      body: { code: ' CODE-2 ' },
    });
  });

  test('lists codes for one class or all classes', async () => {
    const controller = new AbortController();
    await enrollmentService.listCodes('class/1', { signal: controller.signal });
    await enrollmentService.listCodes();

    expect(calls[0]?.url).toBe('/admin/enrollment-codes?classId=class%2F1');
    expect(calls[0]?.options).toEqual({ signal: controller.signal });
    expect(calls[1]?.url).toBe('/admin/enrollment-codes');
  });

  test('creates, updates and deletes codes on encoded routes', async () => {
    await enrollmentService.createCode({ classId: 'class-1', label: 'Week 1', maxUses: 30 });
    await enrollmentService.updateCode('code/1', { isActive: false, maxUses: null });
    await enrollmentService.deleteCode('code/2');

    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: '/admin/enrollment-codes',
      body: { classId: 'class-1', label: 'Week 1', maxUses: 30 },
    });
    expect(calls[1]).toMatchObject({
      method: 'PATCH',
      url: '/admin/enrollment-codes/code%2F1',
      body: { isActive: false, maxUses: null },
    });
    expect(calls[2]).toMatchObject({
      method: 'DELETE',
      url: '/admin/enrollment-codes/code%2F2',
    });
  });
});
