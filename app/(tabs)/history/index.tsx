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
import { useParcels, invalidateLocalParcelQueries } from '../../../hooks/useParcels';
import { HistoryRow } from '../../../components/HistoryRow';
import { requestDeliverySync, subscribeSyncComplete } from '../../../services/delivery-sync';
import { localDeliveryKeys } from '../../../hooks/useLocalDelivery';
import { useQueryClient } from '@tanstack/react-query';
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
  const [refreshing, setRefreshing] = useState(false);

  React.useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(searchInput), 500);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isFetching, refetch, online } = useParcels.search(
    searchQuery,
    pagination.pageIndex,
    pagination.pageSize,
  );

  React.useEffect(() => {
    return subscribeSyncComplete(() => {
      invalidateLocalParcelQueries(queryClient);
      queryClient.invalidateQueries({ queryKey: localDeliveryKeys.all });
    });
  }, [queryClient]);

  useFocusEffect(
    React.useCallback(() => {
      requestDeliverySync(true);
      invalidateLocalParcelQueries(queryClient);
    }, [queryClient]),
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const parcels = data?.rows || [];

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>History</Text>
          <Text style={styles.headerSub}>
            {data?.total ?? parcels.length} total shipments
            {online === false ? ' · offline' : isFetching ? ' · updating…' : ''}
          </Text>
        </View>
      </View>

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
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.md,
    },
    headerTitle: { fontSize: 26, fontWeight: '800', color: C.textPrimary, letterSpacing: -0.5 },
    headerSub: { fontSize: 12, color: C.textMuted, marginTop: 3 },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      backgroundColor: C.elevated,
      borderRadius: Radius.control,
      borderWidth: 1,
      borderColor: C.cardBorder,
      marginHorizontal: Spacing.md,
      marginBottom: Spacing.sm,
      paddingHorizontal: Spacing.md,
      height: 52,
    },
    searchInput: { flex: 1, color: C.textPrimary, fontSize: 14, fontWeight: '500' },
    list: { paddingHorizontal: Spacing.md, paddingTop: 8 },
    empty: { alignItems: 'center', paddingTop: 80, gap: 8 },
    emptyIcon: {
      width: 72,
      height: 72,
      borderRadius: 999,
      backgroundColor: C.card,
      borderWidth: 1,
      borderColor: C.cardBorder,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    emptyText: { fontSize: 16, color: C.textSecondary, fontWeight: '700' },
    emptySubText: { fontSize: 13, color: C.textMuted },
    loader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  });
}
