import {
  UnauthorizedError,
  type AuthSession,
  type IAuthProvider,
} from 'app-domain';
import type { Session } from '@supabase/supabase-js';
import { getSupabaseAdmin, getSupabaseAnon } from '../../../lib/supabase';

function mapAuthFailure(message: string): never {
  throw new UnauthorizedError(message || 'Could not authenticate with Supabase.');
}

export function toSession(session: Session | null): AuthSession {
  if (!session) {
    throw new UnauthorizedError('Could not establish a session.');
  }
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: session.expires_at ?? Math.floor(Date.now() / 1000) + (session.expires_in ?? 3600),
    user: {
      id: session.user.id,
      email: session.user.email ?? '',
    },
  };
}

export class SupabaseAuthAdapter implements IAuthProvider {
  async refresh(refreshToken: string): Promise<AuthSession> {
    const { data, error } = await getSupabaseAnon().auth.refreshSession({
      refresh_token: refreshToken,
    });
    if (error) mapAuthFailure(error.message);
    return toSession(data.session);
  }

  async verify(accessToken: string): Promise<{ id: string; email: string }> {
    const { data, error } = await getSupabaseAdmin().auth.getUser(accessToken);
    if (error || !data.user) {
      throw new UnauthorizedError('The provided token is invalid or has expired.');
    }
    return { id: data.user.id, email: data.user.email ?? '' };
  }

  async signOut(accessToken: string): Promise<void> {
    const { error } = await getSupabaseAdmin().auth.admin.signOut(accessToken);
    if (error) mapAuthFailure(error.message);
  }
}
