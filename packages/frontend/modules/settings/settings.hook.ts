import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SecuritySettings } from 'app-shared';
import { useAuthStatus } from '../auth/auth.hook';
import { settingsService } from './settings.service';

export const SETTINGS_QUERY_KEY = ['admin', 'settings'] as const;

export function useSecuritySettings() {
  const signedIn = useAuthStatus();
  return useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: ({ signal }) => settingsService.get({ signal }),
    enabled: signedIn,
    staleTime: 1000 * 30,
  });
}

export function useUpdateSecuritySettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: SecuritySettings) => settingsService.update(settings),
    onSuccess: (settings) => {
      queryClient.setQueryData(SETTINGS_QUERY_KEY, settings);
    },
  });
}
