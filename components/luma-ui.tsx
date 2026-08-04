import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Radius, Spacing, AppColors } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';

interface LumaCardProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function LumaCard({ title, subtitle, children, style }: LumaCardProps): React.JSX.Element {
  const { Colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: Colors.card, borderColor: Colors.cardBorder },
        style,
      ]}
    >
      {title ? <Text style={[styles.cardTitle, { color: Colors.textPrimary }]}>{title}</Text> : null}
      {subtitle ? (
        <Text style={[styles.cardSubtitle, { color: Colors.textMuted }]}>{subtitle}</Text>
      ) : null}
      {children}
    </View>
  );
}

interface LumaMenuRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description?: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
  iconColor?: string;
  iconBackground?: string;
  titleColor?: string;
  showChevron?: boolean;
  disabled?: boolean;
  nested?: boolean;
}

/** Payments-style drill-down row — icon, title, description, chevron */
export function LumaMenuRow({
  icon,
  title,
  description,
  onPress,
  trailing,
  iconColor,
  iconBackground,
  titleColor,
  showChevron = true,
  disabled = false,
  nested = true,
}: LumaMenuRowProps): React.JSX.Element {
  const { Colors } = useTheme();
  const content = (
    <>
      <View
        style={[
          styles.rowIconWrap,
          {
            backgroundColor: iconBackground ?? Colors.elevated,
            borderRadius: nested ? Radius.lg : Radius.md,
          },
        ]}
      >
        <Ionicons name={icon} size={20} color={iconColor ?? Colors.textPrimary} />
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: titleColor ?? Colors.textPrimary }]}>{title}</Text>
        {description ? (
          <Text style={[styles.rowDescription, { color: Colors.textMuted }]}>{description}</Text>
        ) : null}
      </View>
      {trailing ??
        (showChevron && onPress ? (
          <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
        ) : null)}
    </>
  );

  if (!onPress) {
    return (
      <View
        style={[
          styles.row,
          nested
            ? { backgroundColor: Colors.elevated, borderColor: Colors.cardBorder, borderWidth: 1 }
            : styles.rowFlat,
        ]}
      >
        {content}
      </View>
    );
  }

  return (
    <TouchableOpacity
      style={[
        styles.row,
        nested
          ? { backgroundColor: Colors.elevated, borderColor: Colors.cardBorder, borderWidth: 1 }
          : styles.rowFlat,
      ]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.75}
    >
      {content}
    </TouchableOpacity>
  );
}

interface LumaStatusBadgeProps {
  label: string;
  dotColor: string;
}

/** "Pending Setup" — pill with colored dot */
export function LumaStatusBadge({ label, dotColor }: LumaStatusBadgeProps): React.JSX.Element {
  const { Colors } = useTheme();
  return (
    <View style={[styles.badge, { borderColor: Colors.cardBorder, backgroundColor: Colors.elevated }]}>
      <View style={[styles.badgeDot, { backgroundColor: dotColor }]} />
      <Text style={[styles.badgeText, { color: Colors.textPrimary }]}>{label}</Text>
    </View>
  );
}

interface LumaSegmentOption {
  key: string;
  label: string;
}

interface LumaSegmentedControlProps {
  segments: LumaSegmentOption[];
  value: string;
  onChange: (key: string) => void;
}

/** General / Billing / Goals pill tabs */
export function LumaSegmentedControl({
  segments,
  value,
  onChange,
}: LumaSegmentedControlProps): React.JSX.Element {
  const { Colors } = useTheme();
  return (
    <View style={[styles.segmentTrack, { backgroundColor: Colors.elevated, borderColor: Colors.cardBorder }]}>
      {segments.map((segment) => {
        const active = segment.key === value;
        return (
          <Pressable
            key={segment.key}
            onPress={() => onChange(segment.key)}
            style={[
              styles.segmentItem,
              active && {
                backgroundColor: Colors.card,
                borderColor: Colors.cardBorder,
                borderWidth: 1,
              },
            ]}
          >
            <Text
              style={[
                styles.segmentLabel,
                { color: active ? Colors.textPrimary : Colors.textMuted },
              ]}
            >
              {segment.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

interface LumaProgressBarProps {
  /** 0–1 */
  progress: number;
  height?: number;
}

/** Savings target bar — white fill on muted track */
export function LumaProgressBar({ progress, height = 6 }: LumaProgressBarProps): React.JSX.Element {
  const { Colors } = useTheme();
  const clamped = Math.max(0, Math.min(1, progress));
  return (
    <View style={[styles.progressTrack, { height, backgroundColor: Colors.elevated }]}>
      <View
        style={[
          styles.progressFill,
          {
            width: `${clamped * 100}%`,
            backgroundColor: Colors.primary,
            height,
          },
        ]}
      />
    </View>
  );
}

interface LumaDividerProps {
  inset?: boolean;
}

export function LumaDivider({ inset = false }: LumaDividerProps): React.JSX.Element {
  const { Colors } = useTheme();
  return (
    <View
      style={[
        styles.divider,
        { backgroundColor: Colors.cardBorder },
        inset && { marginLeft: 52 },
      ]}
    />
  );
}

export function lumaPrimaryButtonStyle(C: AppColors) {
  return {
    backgroundColor: C.primary,
    borderRadius: Radius.pill,
    paddingVertical: 14,
    paddingHorizontal: 20,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };
}

export function lumaPrimaryButtonTextStyle(C: AppColors) {
  return {
    color: C.primaryText,
    fontSize: 15,
    fontWeight: '700' as const,
  };
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.card,
    borderWidth: 1,
    padding: 20,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 4,
  },
  cardSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: Radius.lg,
    marginBottom: 8,
  },
  rowFlat: {
    paddingHorizontal: 0,
    marginBottom: 0,
  },
  rowIconWrap: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowDescription: {
    fontSize: 13,
    marginTop: 2,
    lineHeight: 18,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  badgeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  segmentTrack: {
    flexDirection: 'row',
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: Radius.md,
    alignItems: 'center',
  },
  segmentLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  progressTrack: {
    borderRadius: Radius.pill,
    overflow: 'hidden',
    width: '100%',
  },
  progressFill: {
    borderRadius: Radius.pill,
  },
  divider: {
    height: 1,
    marginVertical: Spacing.sm,
  },
});
