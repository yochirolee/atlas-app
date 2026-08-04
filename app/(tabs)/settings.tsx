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
import { LumaCard, LumaMenuRow, LumaDivider } from '../../components/luma-ui';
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

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Settings</Text>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>

        {/* User Summary */}
        <TouchableOpacity style={styles.userSummary} onPress={() => router.push('/profile' as any)}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitial}>
              {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
            </Text>
          </View>
          <View style={styles.userSummaryText}>
            <Text style={styles.userName}>{user?.name || 'User Profile'}</Text>
            <Text style={styles.userEmail}>{user?.email || 'View your details'}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={Colors.textMuted} />
        </TouchableOpacity>

        {/* Preferences */}
        <View style={styles.section}>
          <LumaCard title="Preferences" subtitle="Manage your account settings and preferences.">
            <View style={styles.prefRow}>
              <View style={styles.prefRowText}>
                <Text style={styles.prefLabel}>Dark mode</Text>
                <Text style={styles.prefDescription}>
                  {isDarkMode ? 'Dark theme enabled' : 'Light theme enabled'}
                </Text>
              </View>
              <LumaSwitch value={isDarkMode} onValueChange={toggleTheme} />
            </View>
            <LumaDivider />
            <LumaMenuRow
              icon="notifications-outline"
              title="Notifications"
              description="Receive alerts about deliveries"
              onPress={() => {}}
              nested={false}
            />
          </LumaCard>
        </View>

        {/* Support & Privacy */}
        <View style={styles.section}>
          <LumaCard title="Support & Privacy" subtitle="Help and legal information.">
            <LumaMenuRow
              icon="shield-checkmark"
              title="Privacy Policy"
              description="How we handle your data"
              onPress={handlePrivacyPolicy}
              trailing={<Ionicons name="open-outline" size={18} color={Colors.textMuted} />}
            />
            <LumaMenuRow
              icon="help-circle"
              title="Help Center"
              description="FAQs and contact support"
              onPress={() => {}}
            />
          </LumaCard>
        </View>

        {/* Local delivery data */}
        <View style={styles.section}>
          <LumaCard
            title="Local delivery data"
            subtitle="Clears offline scans and proof on this device only. Server records stay intact."
          >
            <LumaMenuRow
              icon="checkmark-done-outline"
              title="Clear synced"
              description="Remove completed local deliveries"
              onPress={handleClearSynced}
              iconBackground={Colors.amberDim}
              iconColor={Colors.amber}
              showChevron={false}
              disabled={isClearing}
            />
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
            />
          </LumaCard>
        </View>

        {/* Account */}
        <View style={styles.section}>
          <LumaCard title="Account">
            <LumaMenuRow
              icon="log-out"
              title={logoutMutation.isPending ? 'Logging out…' : 'Log Out'}
              description="Sign out of this device"
              onPress={handleLogout}
              iconBackground={Colors.redDim}
              iconColor={Colors.red}
              titleColor={Colors.red}
              showChevron={false}
              disabled={logoutMutation.isPending}
            />
            <LumaDivider />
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
            />
          </LumaCard>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(Colors: AppColors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: Colors.bg,
    },
    scrollContent: {
      paddingBottom: 40,
    },
    header: {
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.md,
    },
    headerTitle: {
      fontSize: 28,
      fontWeight: '700',
      letterSpacing: -0.5,
      color: Colors.textPrimary,
    },
    userSummary: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 20,
      marginHorizontal: Spacing.md,
      backgroundColor: Colors.card,
      borderRadius: Radius.card,
      borderWidth: 1,
      borderColor: Colors.cardBorder,
      marginTop: 8,
    },
    avatarCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: Colors.cyanDim,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarInitial: {
      fontSize: 24,
      fontWeight: '700',
      color: Colors.cyan,
    },
    userSummaryText: {
      flex: 1,
      marginLeft: 16,
    },
    userName: {
      fontSize: 17,
      fontWeight: '700',
      color: Colors.textPrimary,
    },
    userEmail: {
      fontSize: 13,
      color: Colors.textMuted,
      marginTop: 2,
    },
    section: {
      marginTop: 24,
      paddingHorizontal: Spacing.md,
    },
    sectionTitle: {
      fontSize: 11,
      fontWeight: '700',
      marginBottom: 8,
      textTransform: 'uppercase',
      letterSpacing: 1.2,
      color: Colors.textMuted,
      marginLeft: 4,
    },
    sectionHint: {
      fontSize: 12,
      color: Colors.textMuted,
      marginBottom: 10,
      marginLeft: 4,
      lineHeight: 17,
    },
    prefsCard: {
      backgroundColor: Colors.card,
      borderRadius: Radius.card,
      borderWidth: 1,
      borderColor: Colors.cardBorder,
      padding: 20,
    },
    prefsTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: Colors.textPrimary,
      marginBottom: 4,
    },
    prefsSubtitle: {
      fontSize: 13,
      color: Colors.textMuted,
      lineHeight: 18,
      marginBottom: 16,
    },
    prefRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 10,
    },
    prefRowText: {
      flex: 1,
    },
    prefLabel: {
      fontSize: 15,
      fontWeight: '600',
      color: Colors.textPrimary,
    },
    prefDescription: {
      fontSize: 13,
      color: Colors.textMuted,
      marginTop: 2,
      lineHeight: 18,
    },
    prefDivider: {
      height: 1,
      backgroundColor: Colors.cardBorder,
    },
    cardItem: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 14,
      borderRadius: Radius.lg,
      backgroundColor: Colors.card,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: Colors.cardBorder,
    },
    cardIconWrap: {
      width: 40,
      height: 40,
      borderRadius: Radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: Colors.elevated,
    },
    cardItemText: {
      flex: 1,
      fontSize: 15,
      fontWeight: '500',
      marginLeft: 12,
      color: Colors.textPrimary,
    },
    themeTextWrap: {
      flex: 1,
      marginLeft: 12,
    },
    themeSubText: {
      fontSize: 12,
      color: Colors.textMuted,
      marginTop: 1,
    },
    logoutItem: {
      marginTop: 0,
    },
    logoutIconWrap: {
      backgroundColor: Colors.redDim,
    },
    logoutText: {
      color: Colors.red,
    },
  });
}
