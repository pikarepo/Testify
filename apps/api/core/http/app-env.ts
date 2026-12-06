import type { ProfileSnapshot } from 'app-domain';
import type { GuestClassAccess } from '../../middleware/class-access';

export type AppEnv = {
  Variables: {
    profile: ProfileSnapshot;
    /** Present only when a guest presented a verified enrollment code. */
    guestAccess?: GuestClassAccess;
    userId: string;
    email: string;
    accessToken: string;
  };
};
