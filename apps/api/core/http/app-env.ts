import type { ProfileSnapshot } from 'app-domain';

export type AppEnv = {
  Variables: {
    profile: ProfileSnapshot;
    userId: string;
    email: string;
    accessToken: string;
  };
};
