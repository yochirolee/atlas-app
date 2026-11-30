import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Alert, Linking } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useLogOut, useDeleteAccount } from '../../hooks/useAuth';
import { useAppStore } from '../../stores/app-store';
import { useTheme } from '../../hooks/useTheme';
import { Spacing, Radius, AppColors } from '../../constants/theme';
import { LumaSwitch } from '../../components/LumaSwitch';
import { LumaMenuRow, LumaDivider, lumaCardStyle } from '../../components/luma-ui';
import { clearAll, clearSynced } from '../../services/delivery-db';
import { invalidateLocalParcelQueries } from '../../hooks/useParcels';
import { localDeliveryKeys } from '../../hooks/useLocalDelivery';
import * as Haptics from 'expo-haptics';

export default function SettingsScreen() {
  const logoutMutation = useLogOut();
  const deleteAccountMutation = useDeleteAccount();
  const { user, isDarkMode, toggleTheme } = useAppStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { Colors } = useTheme();
  const [isClearing, setIsClearing] = useState(false);

  const refreshLocalCaches = (): void => {
    invalidateLocalParcelQueries(queryClient);
    queryClient.invalidateQueries({ queryKey: localDeliveryKeys.all });
  };

  const handleClearSynced = (): void => {
    Alert.alert(
      'Clear synced deliveries',
      'Remove locally stored deliveries that were already synced to the server. Pending scans and unsynced stops are kept.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear synced',
          style: 'destructive',
          onPress: async () => {
            setIsClearing(true);
            try {
              await clearSynced();
              refreshLocalCaches();
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Alert.alert('Done', 'Synced deliveries cleared from this device.');
            } catch {
              Alert.alert('Error', 'Could not clear synced deliveries.');
            } finally {
              setIsClearing(false);
            }
          },
        },
      ],
    );
  };

  const handleResetLocalDb = (): void => {
    Alert.alert(
      'Reset local database',
      'Delete all local scans, delivery stops, and proof photos on this device. Server data is not affected. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset everything',
          style: 'destructive',
          onPress: async () => {
            setIsClearing(true);
            try {
              await clearAll();
              refreshLocalCaches();
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              Alert.alert('Done', 'Local delivery database reset.');
            } catch {
              Alert.alert('Error', 'Could not reset local database.');
            } finally {
              setIsClearing(false);
            }
          },
        },
      ],
    );
  };

  const handleLogout = () => {
    logoutMutation.mutate();
  };

  const handlePrivacyPolicy = () => {
    Linking.openURL('https://ctenvios.com/privacy').catch(() => {
      Alert.alert('Error', 'Could not open privacy policy link.');
    });
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'Are you absolutely sure? This action is permanent and cannot be undone. All your data will be cleared.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: () => deleteAccountMutation.mutate(),
        },
      ]
    );
  };

  const styles = makeStyles(Colors);

  const group = (label: string, children: React.ReactNode, hint?: string): React.JSX.Element => (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{label}</Text>
      <View style={styles.groupCard}>{children}</View>
      {hint ? <Text style={styles.sectionHint}>{hint}</Text> : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        {router.canGoBack() ? (
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </TouchableOpacity>
        ) : null}
        <Text style={styles.headerTitle}>Settings</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <TouchableOpacity style={styles.userSummary} onPress={() => router.push('/profile' as any)} activeOpacity={0.85}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitial}>
              {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
            </Text>
          </View>
          <View style={styles.userSummaryText}>
            <Text style={styles.userName}>{user?.name || 'User Profile'}</Text>
            <Text style={styles.userEmail}>{user?.email || 'View your details'}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
        </TouchableOpacity>

        {group(
          'Preferences',
          <>
            <View style={styles.prefRow}>
              <View style={[styles.iconWell, { backgroundColor: Colors.elevated }]}>
                <Ionicons name={isDarkMode ? 'moon' : 'sunny'} size={18} color={Colors.textPrimary} />
              </View>
              <View style={styles.prefRowText}>
                <Text style={styles.prefLabel}>Dark mode</Text>
                <Text style={styles.prefDescription}>
                  {isDarkMode ? 'Dark theme enabled' : 'Light theme enabled'}
                </Text>
              </View>
              <LumaSwitch value={isDarkMode} onValueChange={toggleTheme} />
            </View>
            <LumaDivider inset />
            <LumaMenuRow
              icon="notifications-outline"
              title="Notifications"
              description="Dispatch alerts — manage in system settings"
              onPress={() => { void Linking.openSettings(); }}
              nested={false}
            />
          </>,
        )}

        {group(
          'Support & Privacy',
          <>
            <LumaMenuRow
              icon="shield-checkmark-outline"
              title="Privacy Policy"
              description="How we handle your data"
              onPress={handlePrivacyPolicy}
              trailing={<Ionicons name="open-outline" size={18} color={Colors.textMuted} />}
              nested={false}
            />
            <LumaDivider inset />
            <LumaMenuRow
              icon="help-circle-outline"
              title="Help Center"
              description="FAQs and contact support"
              onPress={() => {}}
              nested={false}
            />
          </>,
        )}

        {group(
          'Local delivery data',
          <>
            <LumaMenuRow
              icon="checkmark-done-outline"
              title="Clear synced"
              description="Remove completed local deliveries"
              onPress={handleClearSynced}
              iconBackground={Colors.amberDim}
              iconColor={Colors.amber}
              showChevron={false}
              disabled={isClearing}
              nested={false}
            />
            <LumaDivider inset />
            <LumaMenuRow
              icon="refresh-outline"
              title={isClearing ? 'Clearing…' : 'Reset local database'}
              description="Delete all scans, stops, and photos"
              onPress={handleResetLocalDb}
              iconBackground={Colors.redDim}
              iconColor={Colors.red}
              titleColor={Colors.red}
              showChevron={false}
              disabled={isClearing}
              nested={false}
            />
          </>,
          'Clears offline scans and proof on this device only. Server records stay intact.',
        )}

        {group(
          'Account',
          <>
            <LumaMenuRow
              icon="log-out-outline"
              title={logoutMutation.isPending ? 'Logging out…' : 'Log Out'}
              description="Sign out of this device"
              onPress={handleLogout}
              iconBackground={Colors.redDim}
              iconColor={Colors.red}
              titleColor={Colors.red}
              showChevron={false}
              disabled={logoutMutation.isPending}
              nested={false}
            />
            <LumaDivider inset />
            <LumaMenuRow
              icon="trash-outline"
              title={deleteAccountMutation.isPending ? 'Deleting…' : 'Delete Account'}
              description="Permanent — cannot be undone"
              onPress={handleDeleteAccount}
              iconBackground={Colors.redDim}
              iconColor={Colors.red}
              titleColor={Colors.red}
              showChevron={false}
              disabled={deleteAccountMutation.isPending}
              nested={false}
            />
          </>,
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(Colors: AppColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.bg },
    scrollContent: { paddingBottom: 48 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: Spacing.md,
      paddingTop: Spacing.sm,
      paddingBottom: Spacing.md,
    },
    backBtn: {
      ...lumaCardStyle(Colors),
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: { fontSize: 32, fontWeight: '800', letterSpacing: -0.7, color: Colors.textPrimary },
    userSummary: {
      ...lumaCardStyle(Colors),
      flexDirection: 'row',
      alignItems: 'center',
      padding: 16,
      marginHorizontal: Spacing.md,
      marginTop: 4,
    },
    avatarCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: Colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarInitial: { fontSize: 22, fontWeight: '700', color: Colors.primaryText },
    userSummaryText: { flex: 1, marginLeft: 14 },
    userName: { fontSize: 17, fontWeight: '700', color: Colors.textPrimary, letterSpacing: -0.2 },
    userEmail: { fontSize: 13, color: Colors.textMuted, marginTop: 2 },
    section: { marginTop: 28, paddingHorizontal: Spacing.md },
    sectionTitle: {
      fontSize: 13,
      fontWeight: '600',
      marginBottom: 8,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      color: Colors.textMuted,
      marginLeft: 16,
    },
    sectionHint: {
      fontSize: 12,
      color: Colors.textMuted,
      marginTop: 8,
      marginHorizontal: 16,
      lineHeight: 17,
    },
    groupCard: { ...lumaCardStyle(Colors), paddingHorizontal: 16, paddingVertical: 4 },
    iconWell: {
      width: 40,
      height: 40,
      borderRadius: Radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    prefRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
    prefRowText: { flex: 1 },
    prefLabel: { fontSize: 15, fontWeight: '600', color: Colors.textPrimary },
    prefDescription: { fontSize: 13, color: Colors.textMuted, marginTop: 2, lineHeight: 18 },
  });
}
