import { useInfiniteQuery, useQuery, type InfiniteData, type UseInfiniteQueryResult } from '@tanstack/react-query';
import api, { type PushNotificationItem, type PushNotificationPage } from '../services/api';
import { useAppStore } from '../stores/app-store';

const PAGE_SIZE = 30;

export const notificationKeys = {
  all: ['push-notifications'] as const,
  list: ['push-notifications', 'list'] as const,
  latest: ['push-notifications', 'latest'] as const,
};

export function useNotificationsList(): UseInfiniteQueryResult<InfiniteData<PushNotificationPage, number>, Error> {
  return useInfiniteQuery({
    queryKey: notificationKeys.list,
    queryFn: ({ pageParam }) => api.pushNotifications.list(pageParam, PAGE_SIZE),
    initialPageParam: 1,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((acc, page) => acc + page.rows.length, 0);
      return loaded < lastPage.total ? pages.length + 1 : undefined;
    },
  });
}

/** Notifications newer than the last time the inbox was opened (capped at one page). */
export function useUnreadNotificationsCount(): number {
  const session = useAppStore((state) => state.session);
  const seenAt = useAppStore((state) => state.notificationsSeenAt);
  const { data } = useQuery({
    queryKey: notificationKeys.latest,
    queryFn: () => api.pushNotifications.list(1, PAGE_SIZE),
    enabled: Boolean(session),
    refetchInterval: 60_000,
  });
  return countUnread(data?.rows ?? [], seenAt);
}

export function countUnread(rows: PushNotificationItem[], seenAt: string | null): number {
  if (!seenAt) return rows.length;
  const seen = new Date(seenAt).getTime();
  return rows.filter((row) => new Date(row.created_at).getTime() > seen).length;
}
