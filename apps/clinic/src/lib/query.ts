import { ApiError } from '@physio/api';
import { toast } from '@physio/ui';
import { QueryCache, QueryClient } from '@tanstack/react-query';
import { errorMessage } from './errors';

export const queryClient = new QueryClient({
  // Screens without their own error state still tell the person that something did not load.
  queryCache: new QueryCache({
    onError: (error, query) => {
      const refused = error instanceof ApiError && error.status < 500 && error.status !== 429;
      if (query.state.data === undefined && !refused) toast.error(errorMessage(error), { id: 'load-failed' });
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      networkMode: 'always', // offline must fail visibly, not pause forever looking like an empty list
      retry: (count, error) => {
        // Never retry client errors (auth, validation, not found).
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return count < 2;
      },
    },
    mutations: { retry: false, networkMode: 'always' },
  },
});
