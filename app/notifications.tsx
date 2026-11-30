import React, { useEffect, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, ActivityIndicator, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppColors } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { useNotificationsList } from '../hooks/useNotifications';
import { goBackOr } from '../lib/navigation-back';
import { formatTimestampParts } from '../lib/parse-timestamp';
import { routeForPushData, PUSH_EVENT_TYPES } from '../lib/pushNotifications';
import { useAppStore } from '../stores/app-store';
import type { PushNotificationItem } from '../services/api';
import { LumaGroupSeparator, LumaListRow, LumaScreenHeader, lumaGroupedRowStyle } from '../components/luma-ui';

function iconFor(kind: string): keyof typeof Ionicons.glyphMap {
  return kind === PUSH_EVENT_TYPES.DISPATCH_RECEIVED ? 'cube-outline' : 'notifications-outline';
}

function timeLabel(value: string): string {
  const parts = formatTimestampParts(value);
  return parts ? `${parts.day} · ${parts.time}` : '';
}

export default function NotificationsScreen(): React.JSX.Element {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { Colors } = useTheme();
  const styles = makeStyles(Colors);
  const setSeenAt = useAppStore((state) => state.setNotificationsSeenAt);

  // Unread markers are computed against the value from before this visit.
  const seenAtOnOpen = useRef(useAppStore.getState().notificationsSeenAt);

  const { data, isLoading, isError, refetch, isRefetching, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useNotificationsList();

  const rows = useMemo(() => data?.pages.flatMap((page) => page.rows) ?? [], [data]);
  const newest = rows[0]?.created_at;

  useEffect(() => {
    if (newest) setSeenAt(newest);
  }, [newest, setSeenAt]);

  const isUnread = (item: PushNotificationItem): boolean =>
    !seenAtOnOpen.current || new Date(item.created_at) > new Date(seenAtOnOpen.current);

  const renderItem = ({ item, index }: { item: PushNotificationItem; index: number }): React.JSX.Element => {
    const route = routeForPushData(item.data);
    const unread = isUnread(item);
    const tint = item.kind === PUSH_EVENT_TYPES.DISPATCH_RECEIVED ? Colors.green : Colors.primary;

    return (
      <View style={[lumaGroupedRowStyle(Colors, index, rows.length), { paddingHorizontal: 10 }]}>
        <LumaListRow
          title={item.title}
          subtitle={item.body ?? undefined}
          icon={iconFor(item.kind)}
          avatarTone="soft"
          avatarColor={tint}
          avatarBackground={tint + '18'}
          avatarSize={32}
          titleAccessory={unread ? <View style={[styles.unreadDot, { backgroundColor: Colors.primary }]} /> : undefined}
          footer={<Text style={styles.time}>{timeLabel(item.created_at)}</Text>}
          onPress={route ? () => router.push(route as any) : undefined}
          trailing={route ? <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} /> : <View />}
        />
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <LumaScreenHeader title="Notifications" onBack={() => goBackOr(router, '/')} />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.primary} size="large" />
        </View>
      ) : isError ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={56} color={Colors.textMuted} />
          <Text style={styles.emptyTitle}>Could not load notifications</Text>
          <Text style={styles.emptySub} onPress={() => void refetch()}>
            Tap to retry
          </Text>
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="notifications-off-outline" size={56} color={Colors.textMuted} />
          <Text style={styles.emptyTitle}>No notifications yet</Text>
          <Text style={styles.emptySub}>You'll see received dispatches and other alerts here.</Text>
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderItem}
          ItemSeparatorComponent={() => <LumaGroupSeparator inset={58} />}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 24 }]}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            isFetchingNextPage ? <ActivityIndicator style={{ marginVertical: 16 }} color={Colors.primary} /> : undefined
          }
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} tintColor={Colors.primary} />
          }
        />
      )}
    </View>
  );
}

function makeStyles(C: AppColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: C.bg },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
    emptyTitle: { fontSize: 18, fontWeight: '700', color: C.textPrimary, marginTop: 16 },
    emptySub: { fontSize: 14, color: C.textSecondary, textAlign: 'center', marginTop: 8, lineHeight: 20 },
    listContent: { paddingHorizontal: 10, paddingTop: 8 },
    time: { fontSize: 12, color: C.textMuted, fontWeight: '500' },
    unreadDot: { width: 8, height: 8, borderRadius: 4 },
  });
}
