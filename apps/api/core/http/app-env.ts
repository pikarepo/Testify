import type { ProfileSnapshot } from 'app-domain';
import type { Id } from 'app-shared';
import type { GuestClassAccess } from '../../middleware/class-access';

export type AppEnv = {
  Variables: {
    profile: ProfileSnapshot;
    /** Present only when a guest presented a verified enrollment code. */
    guestAccess?: GuestClassAccess;
    userId: Id;
    email: string;
    accessToken: string;
    /** Present when the request authenticated with a per-user agent token. */
    agentToken?: { id: Id; userId: Id; scopes: string[] };
  };
};
