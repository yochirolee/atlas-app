import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Spacing, Radius, AppColors } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';

interface SyncProgressBannerProps {
  statusLine: string | null;
  photosLine: string | null;
  embedded?: boolean;
}

export function SyncProgressBanner({
  statusLine,
  photosLine,
  embedded = false,
}: SyncProgressBannerProps): React.JSX.Element | null {
  const { Colors } = useTheme();
  const styles = makeStyles(Colors, embedded);

  if (!statusLine && !photosLine) return null;

  return (
    <View style={styles.wrap}>
      {statusLine ? (
        <View style={styles.row}>
          <Ionicons name="cloud-upload-outline" size={14} color={Colors.primary} />
          <Text style={styles.statusText}>{statusLine}</Text>
        </View>
      ) : null}
      {photosLine ? (
        <View style={styles.row}>
          <Ionicons name="camera-outline" size={14} color={Colors.amber} />
          <Text style={styles.photosText}>{photosLine}</Text>
        </View>
      ) : null}
    </View>
  );
}

function makeStyles(C: AppColors, embedded: boolean) {
  return StyleSheet.create({
    wrap: embedded
      ? { marginTop: 6, marginBottom: 4, gap: 4 }
      : {
          marginHorizontal: Spacing.md,
          marginBottom: Spacing.sm,
          paddingHorizontal: Spacing.md,
          paddingVertical: Spacing.sm,
          borderRadius: Radius.xl,
          backgroundColor: C.card,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: C.cardBorder,
          gap: 6,
        },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    statusText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '600',
      color: C.textSecondary,
    },
    photosText: {
      flex: 1,
      fontSize: 12,
      fontWeight: '500',
      color: C.textMuted,
    },
  });
}
