import type { TestIdentity } from '../config/test-identities';
import type { ApiClient } from './api-client';
import { expectSuccess, isRecord } from './assertions';

export async function getProfile(
  api: ApiClient,
  identity: TestIdentity,
): Promise<Record<string, unknown>> {
  const response = await api.get('/auth/me', { identity });
  const envelope = expectSuccess(response);

  if (!isRecord(envelope.data)) {
    throw new Error('Profile response did not contain an object.');
  }

  return envelope.data;
}

export async function getProfileId(api: ApiClient, identity: TestIdentity): Promise<string> {
  const profile = await getProfile(api, identity);
  const id = profile.id;

  if (typeof id !== 'string') {
    throw new Error('Profile response did not contain an id.');
  }

  return id;
}
