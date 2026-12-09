import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SecuritySettings } from 'app-shared';
import { settingsService } from './settings.service';

export const SETTINGS_QUERY_KEY = ['admin', 'settings'] as const;

export function useSecuritySettings() {
  return useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: ({ signal }) => settingsService.get({ signal }),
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
