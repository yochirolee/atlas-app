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
import { Radius, Spacing, Shadows, AppColors } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';

/** Grouped card chrome: white on gray (light) / #1C1C1E on black (dark), hairline + whisper shadow. */
export function lumaCardStyle(C: AppColors): ViewStyle {
  return {
    backgroundColor: C.card,
    borderRadius: Radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.cardBorder,
    ...Shadows.card,
  };
}

/** iOS grouped-list segment: rounds the first/last row so a FlatList reads as one card. */
export function lumaGroupedRowStyle(C: AppColors, index: number, count: number): ViewStyle {
  return {
    backgroundColor: C.card,
    paddingHorizontal: 14,
    borderTopLeftRadius: index === 0 ? Radius.card : 0,
    borderTopRightRadius: index === 0 ? Radius.card : 0,
    borderBottomLeftRadius: index === count - 1 ? Radius.card : 0,
    borderBottomRightRadius: index === count - 1 ? Radius.card : 0,
  };
}

/** Hairline between grouped rows, inset past the leading avatar. */
export function LumaGroupSeparator({ inset = 66 }: { inset?: number }): React.JSX.Element {
  const { Colors } = useTheme();
  return (
    <View style={{ backgroundColor: Colors.card }}>
      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: Colors.separator, marginLeft: inset }} />
    </View>
  );
}

interface LumaScreenHeaderProps {
  title: string;
  onBack?: () => void;
  right?: React.ReactNode;
}

/** Stack header: round back button · centered title · optional trailing action. */
export function LumaScreenHeader({ title, onBack, right }: LumaScreenHeaderProps): React.JSX.Element {
  const { Colors } = useTheme();
  return (
    <View style={styles.screenHeader}>
      <View style={styles.screenHeaderSlot}>
        {onBack ? (
          <TouchableOpacity
            style={[lumaCardStyle(Colors), styles.screenHeaderBtn]}
            onPress={onBack}
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
          </TouchableOpacity>
        ) : null}
      </View>
      <Text style={[styles.screenHeaderTitle, { color: Colors.textPrimary }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.screenHeaderSlot, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

/** Round header action matching the back button. */
export function LumaHeaderButton({
  icon,
  onPress,
  color,
  accessibilityLabel,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  color?: string;
  accessibilityLabel?: string;
}): React.JSX.Element {
  const { Colors } = useTheme();
  return (
    <TouchableOpacity
      style={[lumaCardStyle(Colors), styles.screenHeaderBtn]}
      onPress={onPress}
      accessibilityLabel={accessibilityLabel}
    >
      <Ionicons name={icon} size={20} color={color ?? Colors.primary} />
    </TouchableOpacity>
  );
}

/** Tinted status pill — status color text on a 12% fill of the same color. */
export function LumaStatusPill({ label, color }: { label: string; color: string }): React.JSX.Element {
  return (
    <View style={[styles.statusPill, { backgroundColor: color + '1F' }]}>
      <View style={[styles.statusPillDot, { backgroundColor: color }]} />
      <Text style={[styles.statusPillText, { color }]} numberOfLines={1}>
        {label.replace(/_/g, ' ')}
      </Text>
    </View>
  );
}

interface LumaSectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** "Agent decisions ........ See more" — bold title with muted trailing action. */
export function LumaSectionHeader({
  title,
  actionLabel,
  onAction,
  style,
}: LumaSectionHeaderProps): React.JSX.Element {
  const { Colors } = useTheme();
  return (
    <View style={[styles.sectionHeader, style]}>
      <Text style={[styles.sectionHeaderTitle, { color: Colors.textPrimary }]}>{title}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={[styles.sectionHeaderAction, { color: Colors.textMuted }]}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

interface LumaCardProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function LumaCard({ title, subtitle, children, style }: LumaCardProps): React.JSX.Element {
  const { Colors } = useTheme();
  return (
    <View style={[lumaCardStyle(Colors), styles.card, style]}>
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
        { backgroundColor: Colors.separator },
        inset && { marginLeft: 52, marginVertical: 0 },
      ]}
    />
  );
}

type IoniconName = keyof typeof Ionicons.glyphMap;

interface LumaListRowProps {
  title: string;
  subtitle?: string;
  /** Circular avatar icon (used when initials are not set). */
  icon?: IoniconName;
  /** Initials shown in the avatar (takes priority over icon). */
  initials?: string;
  /** solid = primary fill + contrast glyph; soft = muted fill. */
  avatarTone?: "solid" | "soft";
  avatarColor?: string;
  avatarBackground?: string;
  /** Avatar diameter in px. Default 36. */
  avatarSize?: number;
  trailing?: React.ReactNode;
  trailingIcon?: IoniconName | null;
  /** Optional content inline after the title (e.g. status badge). */
  titleAccessory?: React.ReactNode;
  /** Optional content on the right of the subtitle line (e.g. date). */
  subtitleAccessory?: React.ReactNode;
  /** Optional third line under the subtitle (e.g. status badge). */
  footer?: React.ReactNode;
  onPress?: () => void;
  onTrailingPress?: () => void;
  /** Soft rounded panel like a featured list card. */
  emphasized?: boolean;
  /** Hide the leading avatar (title-only rows). Default true. */
  showAvatar?: boolean;
  disabled?: boolean;
}

function initialsFromTitle(title: string): string {
  const parts = title.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

/**
 * Clean list row — circular avatar, title/subtitle, trailing action.
 * Flat (no card chrome) so lists read like a professional contacts feed.
 */
export function LumaListRow({
  title,
  subtitle,
  icon,
  initials,
  avatarTone = "solid",
  avatarColor,
  avatarBackground,
  avatarSize = 36,
  trailing,
  trailingIcon = "information-circle-outline",
  titleAccessory,
  subtitleAccessory,
  footer,
  onPress,
  onTrailingPress,
  emphasized = false,
  showAvatar = true,
  disabled = false,
}: LumaListRowProps): React.JSX.Element {
  const { Colors } = useTheme();
  const solid = avatarTone === "solid";
  const avatarBg = avatarBackground ?? (solid ? Colors.primaryDim : Colors.elevated);
  const avatarFg = avatarColor ?? (solid ? Colors.primary : Colors.textPrimary);
  const showIcon = Boolean(icon) && !initials;
  const mark = initials
    ? initials.replace(/\s+/g, "").slice(0, 2).toUpperCase()
    : showIcon
      ? ""
      : initialsFromTitle(title);

  const avatar = showAvatar ? (
    <View
      style={[
        listStyles.avatar,
        { backgroundColor: avatarBg, width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2 },
      ]}
    >
      {showIcon ? (
        <Ionicons name={icon!} size={Math.round(avatarSize * 0.44)} color={avatarFg} />
      ) : (
        <Text style={[listStyles.avatarText, { color: avatarFg }]}>{mark}</Text>
      )}
    </View>
  ) : null;

  const trailingNode =
    trailing ??
    (trailingIcon ? (
      <TouchableOpacity
        onPress={onTrailingPress ?? onPress}
        disabled={disabled || (!onTrailingPress && !onPress)}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="button"
      >
        <Ionicons name={trailingIcon} size={22} color={Colors.textMuted} />
      </TouchableOpacity>
    ) : null);

  const body = (
    <>
      {avatar}
      <View style={listStyles.textCol}>
        <View style={listStyles.titleRow}>
          <Text style={[listStyles.title, { color: Colors.textPrimary }]} numberOfLines={1}>
            {title}
          </Text>
          {titleAccessory ? <View style={listStyles.rowAccessory}>{titleAccessory}</View> : null}
        </View>
        {subtitle || subtitleAccessory ? (
          <View style={listStyles.subtitleRow}>
            {subtitle ? (
              <Text style={[listStyles.subtitle, { color: Colors.textMuted, flex: 1 }]} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            {subtitleAccessory ? <View style={listStyles.rowAccessory}>{subtitleAccessory}</View> : null}
          </View>
        ) : null}
        {footer ? <View style={listStyles.footer}>{footer}</View> : null}
      </View>
      {trailingNode}
    </>
  );

  const rowStyle = [
    listStyles.row,
    emphasized && {
      backgroundColor: Colors.elevated,
      borderRadius: Radius["2xl"],
      paddingHorizontal: 14,
      marginBottom: 8,
    },
  ];

  if (!onPress) {
    return <View style={rowStyle}>{body}</View>;
  }

  return (
    <TouchableOpacity style={rowStyle} onPress={onPress} disabled={disabled} activeOpacity={0.7}>
      {body}
    </TouchableOpacity>
  );
}

export function lumaPrimaryButtonStyle(C: AppColors) {
  return {
    backgroundColor: C.primary,
    borderRadius: Radius.control,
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

/** Shared text-field chrome — same radius family as primary buttons. */
export function lumaInputStyle(C: AppColors) {
  return {
    borderRadius: Radius.control,
    borderWidth: 1,
    borderColor: C.cardBorder,
    backgroundColor: C.elevated,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    fontWeight: '500' as const,
    color: C.textPrimary,
  };
}

export function lumaInputWrapStyle(C: AppColors) {
  return {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: Spacing.sm,
    borderRadius: Radius.control,
    borderWidth: 1,
    borderColor: C.cardBorder,
    backgroundColor: C.elevated,
    paddingHorizontal: Spacing.md,
    minHeight: 52,
  };
}

const styles = StyleSheet.create({
  card: {
    padding: 20,
  },
  screenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    height: 56,
  },
  screenHeaderSlot: {
    width: 80,
    justifyContent: 'center',
  },
  screenHeaderBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screenHeaderTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
  },
  statusPillDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionHeaderTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  sectionHeaderAction: {
    fontSize: 14,
    fontWeight: '500',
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

const listStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  textCol: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  subtitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  rowAccessory: {
    marginLeft: "auto",
    flexShrink: 0,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: "400",
    lineHeight: 18,
  },
  footer: {
    marginTop: 8,
    alignSelf: "flex-start",
  },
});
