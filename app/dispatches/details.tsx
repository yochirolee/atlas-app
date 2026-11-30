import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { goBackOr } from '../../lib/navigation-back';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spacing, Radius, Shadows, AppColors } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import api from '../../services/api';
import { useQuery } from '@tanstack/react-query';
import { LumaListRow, LumaScreenHeader, LumaStatusPill, LumaSectionHeader, LumaGroupSeparator, lumaGroupedRowStyle, lumaCardStyle } from '../../components/luma-ui';
import { getStatusConfig, normalizeStatusKey } from '../../constants/status';

export default function DispatchDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const dispatchId = parseInt(id);

  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { Colors } = useTheme();
  const styles = makeStyles(Colors);

  const { data: dispatch, isLoading: loadingDispatch, refetch: refetchDispatch } = useQuery({
    queryKey: ['dispatch', dispatchId],
    queryFn: () => api.dispatch.getById(dispatchId),
  });

  const { data: parcelsData, isLoading: loadingParcels, refetch: refetchParcels } = useQuery({
    queryKey: ['dispatch-parcels', dispatchId],
    queryFn: () => api.dispatch.getParcelsByDispatchId(dispatchId, 0, 500),
  });

  const parcels: any[] = parcelsData?.rows || [];
  const isLoading = loadingDispatch || loadingParcels;

  const getStatusColor = (status?: string): string => {
    switch (status) {
      case 'LOADING': return Colors.amber;
      case 'RECEIVED': return Colors.green;
      case 'SENT':
      case 'DISPATCHED': return Colors.primary;
      default: return Colors.textMuted;
    }
  };

  const formatDate = (value?: string): string =>
    value ? new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '--';

  const statusColor = getStatusColor(dispatch?.status);

  const renderParcel = ({ item, index }: { item: any; index: number }): React.JSX.Element => {
    const statusKey = normalizeStatusKey(item.status);
    const config = getStatusConfig(statusKey === 'DEFAULT' ? item.status : statusKey);
    const statusLabel = config.label || String(item.status || '').replace(/_/g, ' ') || 'Unknown';
    const subtitle =
      [item.description, item.weight ? `${item.weight} lbs` : null, item.agency?.name]
        .filter(Boolean)
        .join(' · ') || 'No description';
    const dateLabel = item.updated_at || item.created_at
      ? new Date(item.updated_at || item.created_at).toLocaleDateString()
      : null;

    return (
      <View style={lumaGroupedRowStyle(Colors, index, parcels.length)}>
      <LumaListRow
        title={item.tracking_number || 'Parcel'}
        subtitle={subtitle}
        icon={(config.icon as any) || 'cube-outline'}
        avatarTone="soft"
        avatarColor={config.color}
        avatarBackground={config.color + '18'}
        titleAccessory={<LumaStatusPill label={statusLabel} color={config.color} />}
        subtitleAccessory={
          dateLabel ? <Text style={[styles.dateText, { color: Colors.textMuted }]}>{dateLabel}</Text> : null
        }
        trailing={<Ionicons name="chevron-forward" size={22} color={Colors.textMuted} />}
      />
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>

      <LumaScreenHeader title={`Dispatch #${dispatchId}`} onBack={() => goBackOr(router, '/dispatches')} />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.primary} size="large" />
        </View>
      ) : (
        <FlatList
          data={parcels}
          keyExtractor={(item) => item.id?.toString() || item.tracking_number}
          renderItem={renderParcel}
          ItemSeparatorComponent={() => <LumaGroupSeparator />}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={() => { refetchDispatch(); refetchParcels(); }}
              tintColor={Colors.primary}
            />
          }
          ListHeaderComponent={
            <View>
              {/* Status hero */}
              <View style={styles.heroCard}>
                <View style={[styles.heroIconWrap, { backgroundColor: statusColor + '15' }]}>
                  <Ionicons
                    name={dispatch?.status === 'RECEIVED' ? 'checkmark-done' : 'paper-plane'}
                    size={26}
                    color={statusColor}
                  />
                </View>
                <View style={[styles.statusBadge, { backgroundColor: statusColor + '15' }]}>
                  <Text style={[styles.statusBadgeText, { color: statusColor }]}>{dispatch?.status || '--'}</Text>
                </View>
                <View style={styles.heroStatsRow}>
                  <View style={styles.heroStat}>
                    <Text style={styles.heroStatVal}>{dispatch?.declared_parcels_count ?? parcels.length}</Text>
                    <Text style={styles.heroStatLab}>Declared</Text>
                  </View>
                  <View style={styles.heroStatDivider} />
                  <View style={styles.heroStat}>
                    <Text style={[styles.heroStatVal, { color: Colors.green }]}>
                      {dispatch?.received_parcels_count ?? 0}
                    </Text>
                    <Text style={styles.heroStatLab}>Received</Text>
                  </View>
                  <View style={styles.heroStatDivider} />
                  <View style={styles.heroStat}>
                    <Text style={styles.heroStatVal}>{dispatch?.declared_weight ?? '--'}</Text>
                    <Text style={styles.heroStatLab}>Weight (lbs)</Text>
                  </View>
                </View>
              </View>

              {/* Info card */}
              <View style={styles.infoCard}>
                <InfoRow label="Payment status" value={dispatch?.payment_status || '--'} styles={styles} />
                <View style={styles.infoDivider} />
                <InfoRow label="Created" value={formatDate(dispatch?.created_at)} styles={styles} />
                <View style={styles.infoDivider} />
                <InfoRow label="Last update" value={formatDate(dispatch?.updated_at)} styles={styles} />
              </View>

              <LumaSectionHeader title={`Parcels (${parcels.length})`} />
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Ionicons name="cube-outline" size={48} color={Colors.textMuted} />
              <Text style={styles.emptyText}>No parcels in this dispatch</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

interface InfoRowProps {
  label: string;
  value: string;
  styles: ReturnType<typeof makeStyles>;
}

function InfoRow({ label, value, styles }: InfoRowProps) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function makeStyles(Colors: AppColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.bg },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    listContent: { paddingHorizontal: Spacing.md, paddingTop: 8, paddingBottom: 48 },

    heroCard: {
      ...lumaCardStyle(Colors),
      padding: 24,
      alignItems: 'center',
      marginBottom: 12,
    },
    heroIconWrap: { width: 56, height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
    statusBadge: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
    statusBadgeText: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
    heroStatsRow: { flexDirection: 'row', alignItems: 'center', marginTop: 20, width: '100%' },
    heroStat: { flex: 1, alignItems: 'center' },
    heroStatVal: { fontSize: 24, fontWeight: '800', color: Colors.textPrimary, letterSpacing: -0.5 },
    heroStatLab: { fontSize: 12, fontWeight: '500', color: Colors.textMuted, marginTop: 2 },
    heroStatDivider: { width: StyleSheet.hairlineWidth, height: 32, backgroundColor: Colors.separator },

    infoCard: {
      ...lumaCardStyle(Colors),
      paddingHorizontal: 16,
      marginBottom: 24,
    },
    infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14 },
    infoLabel: { fontSize: 15, fontWeight: '400', color: Colors.textMuted },
    infoValue: { fontSize: 15, fontWeight: '600', color: Colors.textPrimary },
    infoDivider: { height: StyleSheet.hairlineWidth, backgroundColor: Colors.separator },

    sectionTitle: { fontSize: 15, fontWeight: '800', color: Colors.textPrimary, marginBottom: 4, marginTop: 4 },

    rowBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: Radius.pill,
      borderWidth: 1,
    },
    rowBadgeDot: {
      width: 5,
      height: 5,
      borderRadius: 3,
    },
    rowBadgeText: {
      fontSize: 9,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.2,
    },
    dateText: {
      fontSize: 12,
      fontWeight: '500',
    },

    emptyWrap: { alignItems: 'center', paddingVertical: 48, gap: 12 },
    emptyText: { fontSize: 14, color: Colors.textSecondary },
  });
}
