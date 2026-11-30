import React, { useMemo, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { goBackOr } from '../../lib/navigation-back';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spacing, Radius, Shadows, AppColors } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import api from '../../services/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { LumaListRow, LumaScreenHeader, LumaHeaderButton, LumaStatusPill, LumaGroupSeparator, lumaGroupedRowStyle } from '../../components/luma-ui';
import {
  clearReceiveDraft,
  listReceiveDrafts,
  type ReceiveDraftSummary,
} from '../../lib/dispatch-receive-draft';

function isReceivableStatus(status: string | undefined | null): boolean {
  const key = String(status || '').toUpperCase();
  // Anything not fully received can still be opened for receive / cleanup.
  return key !== '' && key !== 'RECEIVED';
}

interface PendingReceiveItem {
  key: string;
  dispatchId: number | null;
  title: string;
  subtitle: string;
  source: 'local';
  localScanCount?: number;
  local?: ReceiveDraftSummary;
}

export default function DispatchList() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { Colors } = useTheme();
  const styles = makeStyles(Colors);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['dispatches'],
    queryFn: () => api.dispatch.get(0, 50),
  });

  const {
    data: localDrafts = [],
    refetch: refetchLocalDrafts,
    isFetching: loadingLocalDrafts,
  } = useQuery({
    queryKey: ['dispatch-receive-drafts'],
    queryFn: () => listReceiveDrafts(),
  });

  const createMutation = useMutation({
    mutationFn: () => api.dispatch.create(),
    onSuccess: (newDispatch: any) => {
      queryClient.invalidateQueries({ queryKey: ['dispatches'] });
      if (newDispatch?.id) {
        router.push({ pathname: '/dispatches/[id]', params: { id: newDispatch.id.toString() } });
      }
    },
  });

  const dispatches = data?.rows || data?.data?.rows || (Array.isArray(data) ? data : []) || [];

  const pendingReceives = useMemo((): PendingReceiveItem[] => {
    return localDrafts.map((draft) => {
      if (draft.dispatchId == null) {
        return {
          key: 'local-free',
          dispatchId: null,
          title: 'Without dispatch',
          subtitle: `${draft.validCount} valid · ${draft.scans.length} scan(s)`,
          source: 'local' as const,
          localScanCount: draft.scans.length,
          local: draft,
        };
      }

      return {
        key: `local-${draft.dispatchId}`,
        dispatchId: draft.dispatchId,
        title: `Dispatch #${draft.dispatchId}`,
        subtitle: `${draft.validCount} valid · ${draft.scans.length} scan(s)`,
        source: 'local' as const,
        localScanCount: draft.scans.length,
        local: draft,
      };
    });
  }, [localDrafts]);

  // Load-by-ID modal (receive flow)
  const [showLoadModal, setShowLoadModal] = useState(false);
  const [dispatchIdInput, setDispatchIdInput] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  // Where to surface validation errors: the modal (typed ID) or an alert (card button)
  const errorSinkRef = useRef<'modal' | 'alert'>('modal');

  const reportLoadError = (msg: string): void => {
    if (errorSinkRef.current === 'modal') {
      setLoadError(msg);
    } else {
      Alert.alert('Cannot Receive', msg);
    }
  };

  const goToReceive = (dispatchId?: number | null): void => {
    setShowLoadModal(false);
    setDispatchIdInput('');
    setLoadError(null);
    if (dispatchId != null) {
      router.push({ pathname: '/dispatches/receive' as any, params: { id: dispatchId.toString() } });
      return;
    }
    router.push('/dispatches/receive' as any);
  };

  const loadDispatchMutation = useMutation({
    mutationFn: (dispatch_id: number) => api.dispatch.getById(dispatch_id),
    onSuccess: (dispatch: any, dispatch_id: number) => {
      if (dispatch?.status === 'RECEIVED') {
        reportLoadError(`Dispatch #${dispatch_id} was already received.`);
        return;
      }
      if ((dispatch?.declared_parcels_count ?? 0) === 0) {
        reportLoadError(`Dispatch #${dispatch_id} has no parcels to receive.`);
        return;
      }
      goToReceive(dispatch_id);
    },
    onError: (err: any, dispatch_id: number) => {
      if (err?.response?.status === 404) {
        reportLoadError(`Dispatch #${dispatch_id} does not exist.`);
        return;
      }
      reportLoadError(err?.response?.data?.message || 'Failed to load dispatch.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (item: PendingReceiveItem) => {
      await clearReceiveDraft(item.dispatchId);
      return item;
    },
    onSuccess: (item) => {
      queryClient.invalidateQueries({ queryKey: ['dispatch-receive-drafts'] });
      setLoadError(null);
      const label = item.dispatchId != null ? `Dispatch #${item.dispatchId}` : 'Local receive draft';
      Alert.alert('Deleted', `${label} draft was cleared.`);
    },
    onError: (err: any, item) => {
      const label = item.dispatchId != null ? `Dispatch #${item.dispatchId}` : 'local draft';
      Alert.alert(
        'Could not delete',
        err?.response?.data?.message || `Failed to clear ${label}.`,
      );
    },
  });

  const handleLoadDispatch = (): void => {
    const id = parseInt(dispatchIdInput.trim(), 10);
    if (isNaN(id) || id <= 0) {
      setLoadError('Enter a valid dispatch ID.');
      return;
    }
    setLoadError(null);
    errorSinkRef.current = 'modal';
    loadDispatchMutation.mutate(id);
  };

  const handleReceiveDispatch = (dispatch_id: number, fromModal = false): void => {
    if (loadDispatchMutation.isPending || deleteMutation.isPending) return;
    errorSinkRef.current = fromModal ? 'modal' : 'alert';
    loadDispatchMutation.mutate(dispatch_id);
  };

  const handleOpenPending = (item: PendingReceiveItem): void => {
    if (loadDispatchMutation.isPending || deleteMutation.isPending) return;
    goToReceive(item.dispatchId);
  };

  const handleDeletePending = (item: PendingReceiveItem): void => {
    if (deleteMutation.isPending || loadDispatchMutation.isPending) return;
    const label = item.dispatchId != null ? `Dispatch #${item.dispatchId}` : 'this local receive draft';
    Alert.alert('Clear local draft', `Clear ${label}? Scans saved on this device will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => deleteMutation.mutate(item),
      },
    ]);
  };

  const openReceiveSheet = (): void => {
    setLoadError(null);
    setDispatchIdInput('');
    setShowLoadModal(true);
    void refetchLocalDrafts();
  };

  const sourceMeta = (): { label: string; color: string; bg: string; icon: any } => ({
    label: 'Local',
    color: Colors.amber,
    bg: Colors.amberDim,
    icon: 'phone-portrait-outline',
  });

  const renderDispatch = ({ item, index }: { item: any; index: number }): React.JSX.Element => {
    const parcelCount = item.declared_parcels_count ?? item.parcels_count ?? item._count?.parcels ?? 0;
    const isReceived = item.status === 'RECEIVED';
    const receivable = isReceivableStatus(item.status);
    const isLoadingThis = loadDispatchMutation.isPending && loadDispatchMutation.variables === item.id;
    const agency = item.sender_agency?.name || 'Unknown Agency';
    const dateLabel = new Date(item.created_at).toLocaleDateString();
    const statusColor =
      item.status === 'RECEIVED'
        ? Colors.green
        : item.status === 'LOADING'
          ? Colors.amber
          : receivable
            ? Colors.primary
            : Colors.textMuted;
    const statusIcon =
      item.status === 'RECEIVED'
        ? 'checkmark-done-outline'
        : item.status === 'LOADING'
          ? 'time-outline'
          : receivable
            ? 'paper-plane-outline'
            : 'ellipse-outline';

    return (
      <View style={[lumaGroupedRowStyle(Colors, index, dispatches.length), { paddingHorizontal: 10 }]}>
      <LumaListRow
        title={`Dispatch #${item.id}`}
        subtitle={agency}
        footer={
          <View style={styles.rowMeta}>
            <View style={styles.rowMetaItem}>
              <Ionicons name="cube-outline" size={13} color={Colors.textSecondary} />
              <Text style={styles.rowMetaText}>
                {parcelCount} {parcelCount === 1 ? 'parcel' : 'parcels'}
              </Text>
            </View>
            {item.declared_weight ? (
              <View style={styles.rowMetaItem}>
                <Ionicons name="scale-outline" size={13} color={Colors.textSecondary} />
                <Text style={styles.rowMetaText}>{item.declared_weight} lbs</Text>
              </View>
            ) : null}
          </View>
        }
        icon={statusIcon as any}
        avatarTone="soft"
        avatarColor={statusColor}
        avatarBackground={statusColor + '18'}
        avatarSize={28}
        titleAccessory={<LumaStatusPill label={item.status} color={statusColor} />}
        subtitleAccessory={
          <Text style={[styles.dateText, { color: Colors.textMuted }]}>{dateLabel}</Text>
        }
        onPress={() =>
          isReceived
            ? router.push({ pathname: '/dispatches/details' as any, params: { id: item.id.toString() } })
            : router.push({ pathname: '/dispatches/[id]', params: { id: item.id.toString() } })
        }
        trailing={
          receivable ? (
            <TouchableOpacity
              onPress={() => handleReceiveDispatch(item.id)}
              disabled={loadDispatchMutation.isPending}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              {isLoadingThis ? (
                <ActivityIndicator size="small" color={Colors.green} />
              ) : (
                <Ionicons name="cloud-download-outline" size={22} color={Colors.green} />
              )}
            </TouchableOpacity>
          ) : (
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          )
        }
      />
      </View>
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>

      <LumaScreenHeader
        title="Dispatches"
        onBack={() => goBackOr(router, '/')}
        right={
          <LumaHeaderButton
            icon="cloud-download-outline"
            color={Colors.green}
            onPress={openReceiveSheet}
            accessibilityLabel="Receive"
          />
        }
      />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={Colors.primary} size="large" />
        </View>
      ) : dispatches.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="paper-plane-outline" size={64} color={Colors.textMuted} />
          <Text style={styles.emptyTitle}>No Dispatches found</Text>
          <Text style={styles.emptySub}>Create a new dispatch to start receiving parcels.</Text>
          <TouchableOpacity 
            style={[styles.createBtnInline, { backgroundColor: Colors.primary }]}
            onPress={() => createMutation.mutate()}
            disabled={createMutation.isPending}
          >
            <Text style={[styles.createBtnText, { color: Colors.primaryText }]}>Create First Dispatch</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={dispatches}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderDispatch}
          ItemSeparatorComponent={() => <LumaGroupSeparator inset={54} />}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={() => {
                void refetch();
                void refetchLocalDrafts();
              }}
              tintColor={Colors.primary}
            />
          }
        />
      )}

      {/* FAB */}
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

      <Modal
        visible={showLoadModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowLoadModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetWrap}
        >
          <Pressable style={styles.sheetBackdrop} onPress={() => setShowLoadModal(false)} />
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            <View style={styles.sheetHandle} />

            <View style={styles.sheetHeader}>
              <View style={styles.sheetHeaderText}>
                <Text style={styles.sheetTitle}>Receive</Text>
                <Text style={styles.sheetSub}>
                  {pendingReceives.length > 0
                    ? 'Resume a local draft, enter an ID, or scan freely.'
                    : 'Load a dispatch by ID, or scan freely without one.'}
                </Text>
              </View>
              <TouchableOpacity style={styles.sheetCloseBtn} onPress={() => setShowLoadModal(false)}>
                <Ionicons name="close" size={18} color={Colors.textPrimary} />
              </TouchableOpacity>
            </View>

            {pendingReceives.length > 0 || loadingLocalDrafts ? (
              <View style={styles.pendingBlock}>
                <View style={styles.pendingLabelRow}>
                  <Text style={styles.pendingLabel}>Pending ({pendingReceives.length})</Text>
                  {loadingLocalDrafts ? <ActivityIndicator size="small" color={Colors.textMuted} /> : null}
                </View>
                <ScrollView
                  style={styles.pendingList}
                  nestedScrollEnabled
                  keyboardShouldPersistTaps="handled"
                >
                  {pendingReceives.map((item) => {
                    const meta = sourceMeta();
                    const isLoadingThis =
                      item.dispatchId != null &&
                      loadDispatchMutation.isPending &&
                      loadDispatchMutation.variables === item.dispatchId;
                    const isDeletingThis =
                      deleteMutation.isPending && deleteMutation.variables?.key === item.key;
                    return (
                      <View key={item.key} style={styles.pendingRow}>
                        <TouchableOpacity
                          style={styles.pendingMain}
                          activeOpacity={0.85}
                          disabled={loadDispatchMutation.isPending || deleteMutation.isPending}
                          onPress={() => handleOpenPending(item)}
                        >
                          <View style={[styles.receiveIcon, { backgroundColor: meta.bg }]}>
                            {isLoadingThis ? (
                              <ActivityIndicator size="small" color={meta.color} />
                            ) : (
                              <Ionicons name={meta.icon} size={18} color={meta.color} />
                            )}
                          </View>
                          <View style={styles.receiveCardCopy}>
                            <View style={styles.pendingTitleRow}>
                              <Text style={styles.receiveCardTitle} numberOfLines={1}>
                                {item.title}
                              </Text>
                              <View style={[styles.sourceBadge, { backgroundColor: meta.bg }]}>
                                <Text style={[styles.sourceBadgeText, { color: meta.color }]}>{meta.label}</Text>
                              </View>
                            </View>
                            <Text style={styles.receiveCardSub} numberOfLines={2}>
                              {item.subtitle}
                            </Text>
                          </View>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.pendingDeleteBtn}
                          onPress={() => handleDeletePending(item)}
                          disabled={deleteMutation.isPending || loadDispatchMutation.isPending}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          accessibilityLabel={`Delete ${item.title}`}
                        >
                          {isDeletingThis ? (
                            <ActivityIndicator size="small" color={Colors.red} />
                          ) : (
                            <Ionicons name="trash-outline" size={18} color={Colors.red} />
                          )}
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.receiveCard}>
              <View style={styles.receiveCardTop}>
                <View style={[styles.receiveIcon, { backgroundColor: Colors.greenDim }]}>
                  <Ionicons name="keypad-outline" size={18} color={Colors.green} />
                </View>
                <View style={styles.receiveCardCopy}>
                  <Text style={styles.receiveCardTitle}>By dispatch ID</Text>
                  <Text style={styles.receiveCardSub}>Open an existing dispatch to receive its parcels</Text>
                </View>
              </View>

              <View style={[styles.idInputRow, loadError != null && styles.idInputRowError]}>
                <Text style={styles.idHash}>#</Text>
                <TextInput
                  style={styles.idInput}
                  value={dispatchIdInput}
                  onChangeText={(t) => {
                    setDispatchIdInput(t.replace(/[^0-9]/g, ''));
                    setLoadError(null);
                  }}
                  placeholder="Dispatch ID"
                  placeholderTextColor={Colors.textMuted}
                  keyboardType="number-pad"
                  autoFocus={pendingReceives.length === 0}
                  returnKeyType="go"
                  onSubmitEditing={handleLoadDispatch}
                />
              </View>

              {loadError != null ? <Text style={styles.sheetError}>{loadError}</Text> : null}

              <TouchableOpacity
                style={[
                  styles.continueBtn,
                  (dispatchIdInput.trim() === '' || loadDispatchMutation.isPending) && { opacity: 0.45 },
                ]}
                onPress={handleLoadDispatch}
                disabled={dispatchIdInput.trim() === '' || loadDispatchMutation.isPending}
                activeOpacity={0.85}
              >
                {loadDispatchMutation.isPending ? (
                  <ActivityIndicator color={Colors.primaryText} size="small" />
                ) : (
                  <>
                    <Text style={styles.continueBtnText}>Continue</Text>
                    <Ionicons name="arrow-forward" size={18} color={Colors.primaryText} />
                  </>
                )}
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.smartReceiveRow}
              activeOpacity={0.85}
              onPress={() => {
                setShowLoadModal(false);
                setDispatchIdInput('');
                setLoadError(null);
                router.push('/dispatches/receive' as any);
              }}
            >
              <View style={[styles.receiveIcon, { backgroundColor: Colors.primaryDim }]}>
                <Ionicons name="scan-outline" size={18} color={Colors.primary} />
              </View>
              <View style={styles.receiveCardCopy}>
                <Text style={styles.receiveCardTitle}>Without dispatch</Text>
                <Text style={styles.receiveCardSub}>Smart receive — scan parcels freely</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
  headerReceiveBtn: { width: 44, height: 44, borderRadius: 999, backgroundColor: Colors.greenDim, alignItems: 'center', justifyContent: 'center' },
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
  rowMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 2,
  },
  rowMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.elevated,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  rowMetaText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: Spacing.md,
    paddingTop: 10,
  },
  sheetHandle: {
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: Colors.separator,
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: Spacing.md,
  },
  sheetHeaderText: { flex: 1, minWidth: 0, gap: 4 },
  sheetTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: Colors.textPrimary,
    letterSpacing: -0.4,
  },
  sheetSub: {
    fontSize: 14,
    fontWeight: '400',
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  sheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingBlock: {
    marginBottom: 10,
    gap: 8,
  },
  pendingLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 2,
  },
  pendingLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  pendingList: {
    maxHeight: 260,
  },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.elevated,
    borderRadius: Radius.xl,
    paddingVertical: 12,
    paddingLeft: Spacing.md,
    paddingRight: 10,
    marginBottom: 8,
  },
  pendingMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  pendingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  sourceBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.pill,
  },
  sourceBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  pendingDeleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.redDim,
  },
  receiveCard: {
    backgroundColor: Colors.elevated,
    borderRadius: Radius.xl,
    padding: Spacing.md,
    gap: 12,
    marginBottom: 10,
  },
  receiveCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  receiveIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiveCardCopy: { flex: 1, minWidth: 0, gap: 2 },
  receiveCardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textPrimary,
    letterSpacing: -0.2,
  },
  receiveCardSub: {
    fontSize: 13,
    fontWeight: '400',
    color: Colors.textMuted,
    lineHeight: 18,
  },
  idInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderRadius: Radius.control,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    paddingHorizontal: 14,
    minHeight: 52,
    gap: 4,
  },
  idInputRowError: {
    borderColor: Colors.red,
  },
  idHash: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.textMuted,
    letterSpacing: -0.2,
  },
  idInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: Colors.textPrimary,
    letterSpacing: 0.2,
    paddingVertical: 12,
  },
  sheetError: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.red,
  },
  continueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    borderRadius: Radius.control,
    paddingVertical: 15,
  },
  continueBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.primaryText,
  },
  smartReceiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.elevated,
    borderRadius: Radius.xl,
    padding: Spacing.md,
  },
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
  listContent: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 110 },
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
