import type { AuthSession, ProfileSnapshot } from 'app-domain';

export type AppEnv = {
  Variables: {
    profile: ProfileSnapshot;
    userId: string;
    email: string;
    accessToken: string;
    /** Set by the refresh blocklist guard so the controller need not rotate twice. */
    refreshedSession?: AuthSession;
  };
};
