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
  const avatarBg = avatarBackground ?? (solid ? Colors.textPrimary : Colors.elevated);
  const avatarFg = avatarColor ?? (solid ? Colors.bg : Colors.textPrimary);
  const showIcon = Boolean(icon) && !initials;
  const mark = initials
    ? initials.replace(/\s+/g, "").slice(0, 2).toUpperCase()
    : showIcon
      ? ""
      : initialsFromTitle(title);

  const avatar = showAvatar ? (
    <View style={[listStyles.avatar, { backgroundColor: avatarBg }]}>
      {showIcon ? (
        <Ionicons name={icon!} size={16} color={avatarFg} />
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
