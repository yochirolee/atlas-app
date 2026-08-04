import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  StatusBar,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { Spacing, Radius, AppColors } from '../../../constants/theme';
import { useTheme } from '../../../hooks/useTheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useParcels } from '../../../hooks/useParcels';
import { HistoryRow } from '../../../components/HistoryRow';
import { clearSynced, clearAll, getStopStats, getDeliveryQueueStats } from '../../../services/delivery-db';
import { runDeliverySync, subscribeSyncComplete, requestDeliverySync } from '../../../services/delivery-sync';
import { invalidateLocalParcelQueries } from '../../../hooks/useParcels';
import { localDeliveryKeys } from '../../../hooks/useLocalDelivery';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useDeliverySyncProgress } from '../../../hooks/useDeliverySyncProgress';
import { SyncProgressBanner } from '../../../components/SyncProgressBanner';
import { LumaCard, LumaProgressBar, LumaStatusBadge } from '../../../components/luma-ui';
import { useTabBarScrollPadding } from '../../../hooks/useTabBarInsets';

export default function History() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const listBottomPadding = useTabBarScrollPadding(16);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [pagination] = useState({ pageIndex: 0, pageSize: 50 });
  const { Colors } = useTheme();
  const styles = makeStyles(Colors);

  const [sessionStats, setSessionStats] = useState({ total: 0, pending: 0, synced: 0 });
  const [queueStats, setQueueStats] = useState({ orphans: 0, pendingStops: 0, errorStops: 0 });
  const [isSyncing, setIsSyncing] = useState(false);
  const { statusLine, photosLine, refreshPlans } = useDeliverySyncProgress();

  React.useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(searchInput), 500);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isFetching, refetch, online } = useParcels.search(
    searchQuery,
    pagination.pageIndex,
    pagination.pageSize,
  );

  const refreshSession = React.useCallback(async () => {
    const [s, queue] = await Promise.all([getStopStats(), getDeliveryQueueStats()]);
    setSessionStats(s);
    setQueueStats(queue);
  }, []);

  React.useEffect(() => {
    return subscribeSyncComplete(() => {
      invalidateLocalParcelQueries(queryClient);
      queryClient.invalidateQueries({ queryKey: localDeliveryKeys.all });
      void refreshSession();
    });
  }, [queryClient, refreshSession]);

  React.useEffect(() => {
    refreshSession();
  }, [data]);

  useFocusEffect(
    React.useCallback(() => {
      requestDeliverySync(true);
      void refreshSession();
      void refreshPlans();
      invalidateLocalParcelQueries(queryClient);
    }, [queryClient, refreshSession, refreshPlans]),
  );

  const handleReset = async () => {
    await clearAll();
    await refreshSession();
    refetch();
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  };

  const handleClearSynced = async () => {
    await clearSynced();
    await refreshSession();
    refetch();
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      await runDeliverySync();
      await refreshSession();
      refetch();
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setIsSyncing(false);
    }
  };

  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refetch(), refreshSession()]);
    } finally {
      setRefreshing(false);
    }
  };

  const parcels = data?.rows || [];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" />

      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>History</Text>
          <SyncProgressBanner embedded statusLine={statusLine} photosLine={photosLine} />
          <Text style={styles.headerSub}>
            {data?.total ?? parcels.length} total shipments
            {queueStats.orphans > 0 ? ` · ${queueStats.orphans} sin proof` : ''}
            {queueStats.pendingStops > 0 ? ` · ${queueStats.pendingStops} pendiente sync` : ''}
            {queueStats.errorStops > 0 ? ` · ${queueStats.errorStops} error` : ''}
            {online === false ? ' · offline' : isFetching ? ' · updating…' : ''}
          </Text>
        </View>

        {sessionStats.total > 0 && (
          <View style={styles.sessionActions}>
            {sessionStats.pending > 0 && queueStats.errorStops > 0 ? (
              <LumaStatusBadge label={`${queueStats.errorStops} failed`} dotColor={Colors.red} />
            ) : null}
          </View>
        )}
      </View>

      {/* Sync summary */}
      {sessionStats.total > 0 && (
        <View style={styles.statsSection}>
          <LumaCard>
            <View style={styles.statsHeader}>
              <View>
                <Text style={styles.statsLabel}>Session sync</Text>
                <Text style={styles.statsValue}>
                  {sessionStats.synced}/{sessionStats.total}
                </Text>
              </View>
              {sessionStats.pending > 0 ? (
                <LumaStatusBadge label="Pending sync" dotColor={Colors.amber} />
              ) : (
                <LumaStatusBadge label="All synced" dotColor={Colors.green} />
              )}
            </View>
            <LumaProgressBar progress={sessionStats.synced / sessionStats.total} />
            {sessionStats.pending > 0 && (
              <TouchableOpacity
                style={[styles.syncBtn, { backgroundColor: Colors.primary }]}
                onPress={handleSync}
                disabled={isSyncing}
              >
                {isSyncing ? (
                  <ActivityIndicator size="small" color={Colors.primaryText} />
                ) : (
                  <Text style={[styles.syncBtnText, { color: Colors.primaryText }]}>
                    Sync {sessionStats.pending} pending
                  </Text>
                )}
              </TouchableOpacity>
            )}
          </LumaCard>
        </View>
      )}

      {/* Search */}
      <View style={styles.searchWrap}>
        <Ionicons name="search" size={16} color={Colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar…"
          placeholderTextColor={Colors.textMuted}
          value={searchInput}
          onChangeText={setSearchInput}
          selectionColor={Colors.primary}
        />
        {searchInput.length > 0 && (
          <TouchableOpacity
            onPress={() => {
              setSearchInput('');
              setSearchQuery('');
            }}
          >
            <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {isLoading ? (
        <View style={styles.loader}>
          <ActivityIndicator color={Colors.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={parcels}
          keyExtractor={(item: any) => item.id.toString()}
          refreshing={refreshing}
          onRefresh={handleRefresh}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.list, { paddingBottom: listBottomPadding }]}
          renderItem={({ item }: { item: any }) => (
            <HistoryRow
              item={item}
              type="parcel"
              onPress={() => {
                const hbl = item.tracking_number;
                if (hbl) router.push({ pathname: '/history/[id]', params: { id: hbl } });
              }}
            />
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Ionicons name="time-outline" size={32} color={Colors.textMuted} />
              </View>
              <Text style={styles.emptyText}>No shipments found</Text>
              <Text style={styles.emptySubText}>Try a different search term</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

function makeStyles(C: AppColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: C.bg },
    header: {
      paddingHorizontal: Spacing.md, paddingVertical: Spacing.md,
      flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    },
    sessionActions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
    actionBtn: {
      flexDirection: 'row', alignItems: 'center', gap: 6,
      paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1,
    },
    actionText: { fontSize: 13, fontWeight: '700' },
    headerTitle: { fontSize: 26, fontWeight: '800', color: C.textPrimary, letterSpacing: -0.5 },
    headerSub: { fontSize: 12, color: C.textMuted, marginTop: 3 },
    statsSection: { paddingHorizontal: Spacing.md, marginBottom: Spacing.sm },
    statsHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    statsLabel: { fontSize: 13, fontWeight: '600', color: C.textMuted },
    statsValue: { fontSize: 28, fontWeight: '800', color: C.textPrimary, letterSpacing: -0.5, marginTop: 2 },
    syncBtn: {
      marginTop: 14,
      paddingVertical: 12,
      borderRadius: Radius.pill,
      alignItems: 'center',
    },
    syncBtnText: { fontSize: 14, fontWeight: '700' },
    searchWrap: {
      flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
      backgroundColor: C.card, borderRadius: Radius.lg, borderWidth: 1,
      borderColor: C.cardBorder, marginHorizontal: Spacing.md,
      marginBottom: Spacing.sm, paddingHorizontal: Spacing.md, height: 48,
    },
    searchInput: { flex: 1, color: C.textPrimary, fontSize: 14, fontWeight: '500' },
    list: { paddingHorizontal: Spacing.md, paddingTop: 4 },
    empty: { alignItems: 'center', paddingTop: 80, gap: 8 },
    emptyIcon: {
      width: 72, height: 72, borderRadius: 999, backgroundColor: C.card,
      borderWidth: 1, borderColor: C.cardBorder,
      alignItems: 'center', justifyContent: 'center', marginBottom: 4,
    },
    emptyText: { fontSize: 16, color: C.textSecondary, fontWeight: '700' },
    emptySubText: { fontSize: 13, color: C.textMuted },
    loader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  });
}
