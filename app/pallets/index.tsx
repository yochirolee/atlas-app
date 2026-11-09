import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { goBackOr } from '../../lib/navigation-back';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spacing, Radius, Shadows, AppColors } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import api from '../../services/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { LumaListRow } from '../../components/luma-ui';

export default function PalletList() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { Colors } = useTheme();
  const styles = makeStyles(Colors);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['pallets'],
    queryFn: () => api.pallets.get(0, 50),
  });

  const createMutation = useMutation({
    mutationFn: () => api.pallets.create(),
    onSuccess: (newPallet) => {
      queryClient.invalidateQueries({ queryKey: ['pallets'] });
      if (newPallet?.id) {
        router.push({ pathname: '/pallets/[id]', params: { id: newPallet.id.toString() } });
      }
    },
  });

  const pallets = data?.rows || [];

  const renderPallet = ({ item }: { item: any }) => {
    const count = item.parcels_count ?? item.parcel_count ?? item._count?.parcels ?? 0;
    const agency = item.agency?.name || 'Unknown Agency';
    const dateLabel = new Date(item.created_at).toLocaleDateString();
    const statusColor =
      item.status === 'OPEN'
        ? Colors.green
        : item.status === 'CLOSED'
          ? Colors.amber
          : Colors.textMuted;
    const statusIcon =
      item.status === 'OPEN'
        ? 'lock-open-outline'
        : item.status === 'CLOSED'
          ? 'lock-closed-outline'
          : 'apps-outline';

    return (
      <LumaListRow
        title={`Pallet #${item.id}`}
        subtitle={`${agency} · ${count} parcels`}
        icon={statusIcon as any}
        avatarTone="soft"
        avatarColor={statusColor}
        avatarBackground={statusColor + '18'}
        titleAccessory={
          <View style={[styles.statusBadge, { borderColor: Colors.cardBorder, backgroundColor: Colors.elevated }]}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <Text style={[styles.statusBadgeText, { color: Colors.textSecondary }]}>{item.status}</Text>
          </View>
        }
        subtitleAccessory={
          <Text style={[styles.dateText, { color: Colors.textMuted }]}>{dateLabel}</Text>
        }
        trailing={<Ionicons name="chevron-forward" size={22} color={Colors.textMuted} />}
        onPress={() => router.push({ pathname: '/pallets/[id]', params: { id: item.id.toString() } })}
      />
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" />
      
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => goBackOr(router, '/')}>
          <Ionicons name="arrow-back" size={24} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Pallets</Text>
        <View style={{ width: 44 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.primary} size="large" />
        </View>
      ) : pallets.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="apps-outline" size={64} color={Colors.textMuted} />
          <Text style={styles.emptyTitle}>No Pallets found</Text>
          <Text style={styles.emptySub}>Create a new pallet to start scanning parcels into it.</Text>
          <TouchableOpacity 
            style={[styles.createBtnInline, { backgroundColor: Colors.primary }]}
            onPress={() => createMutation.mutate()}
            disabled={createMutation.isPending}
          >
            <Text style={[styles.createBtnText, { color: Colors.primaryText }]}>Create First Pallet</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={pallets}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderPallet}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={isLoading} onRefresh={() => { void refetch(); }} tintColor={Colors.primary} />
          }
        />
      )}

      {/* FAB — Uber Black */}
      <TouchableOpacity
        style={[styles.fab, { backgroundColor: Colors.primary }]}
        onPress={() => createMutation.mutate()}
        disabled={createMutation.isPending}
        activeOpacity={0.85}
      >
        {createMutation.isPending ? (
          <ActivityIndicator color={Colors.primaryText} />
        ) : (
          <Ionicons name="add" size={28} color={Colors.primaryText} />
        )}
      </TouchableOpacity>
    </View>
  );
}

function makeStyles(Colors: AppColors) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    height: 56,
  },
  backBtn: { width: 44, height: 44, borderRadius: 999, backgroundColor: Colors.elevated, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 20, fontWeight: '700', color: Colors.textPrimary, letterSpacing: -0.5 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: Colors.textPrimary, marginTop: 16 },
  emptySub: { fontSize: 14, color: Colors.textSecondary, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  createBtnInline: {
    marginTop: 24,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: Radius.control,
  },
  createBtnText: { fontWeight: '600', fontSize: 15 },
  listContent: { paddingHorizontal: Spacing.md, paddingTop: 4, paddingBottom: 100 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  statusBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  dateText: {
    fontSize: 12,
    fontWeight: '500',
  },
  fab: {
    position: 'absolute',
    bottom: 32,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.elevated,
  },
});
}
