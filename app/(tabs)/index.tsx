import React from "react";
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Spacing, Radius, Shadows, AppColors } from "../../constants/theme";
import { useTheme } from "../../hooks/useTheme";
import { useTabBarScrollPadding } from "../../hooks/useTabBarInsets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppStore } from "../../stores/app-store";
import { lumaCardStyle, LumaSectionHeader } from "../../components/luma-ui";
import { useUnreadNotificationsCount } from "../../hooks/useNotifications";

interface QuickAction {
   key: string;
   title: string;
   subtitle: string;
   icon: keyof typeof Ionicons.glyphMap;
   tone: "purple" | "cyan" | "green";
   href: string;
}

const QUICK_ACTIONS: readonly QuickAction[] = [
   { key: "pallets", title: "Pallets", subtitle: "Build & scan", icon: "apps-outline", tone: "purple", href: "/pallets" },
   { key: "dispatches", title: "Dispatches", subtitle: "Create & receive", icon: "paper-plane-outline", tone: "cyan", href: "/dispatches" },
] as const;

export default function Dashboard(): React.JSX.Element {
   const router = useRouter();
   const insets = useSafeAreaInsets();
   const scrollBottomPadding = useTabBarScrollPadding(24);
   const { Colors } = useTheme();
   const styles = makeStyles(Colors);
   const { user } = useAppStore();
   const unread = useUnreadNotificationsCount();

   const now = new Date();
   const firstName = user?.name?.trim().split(/\s+/)[0];
   const toneColors = {
      purple: { fg: Colors.purple, bg: Colors.purpleDim },
      cyan: { fg: Colors.primary, bg: Colors.primaryDim },
      green: { fg: Colors.green, bg: Colors.greenDim },
   } as const;

   return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
         <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: scrollBottomPadding }}
         >
            {/* ── Header ── */}
            <View style={styles.header}>
               <View style={{ flex: 1 }}>
                  <Text style={styles.headerDate}>
                     {now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
                  </Text>
                  <Text style={styles.headerTitle} numberOfLines={1}>
                     {user?.name?.trim() || "Welcome"}
                  </Text>
               </View>
               <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={() => router.push("/notifications" as any)}
                  accessibilityLabel={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
               >
                  <Ionicons name="notifications-outline" size={20} color={Colors.textPrimary} />
                  {unread > 0 ? (
                     <View style={styles.badge}>
                        <Text style={styles.badgeText}>{unread > 9 ? "9+" : unread}</Text>
                     </View>
                  ) : null}
               </TouchableOpacity>
               <TouchableOpacity
                  style={styles.avatarBtn}
                  onPress={() => router.push("/(tabs)/settings" as any)}
                  accessibilityLabel="Settings"
               >
                  <Text style={styles.avatarText}>{firstName ? firstName.charAt(0).toUpperCase() : "A"}</Text>
               </TouchableOpacity>
            </View>

            {/* ── Scan hero ── */}
            <TouchableOpacity style={styles.hero} onPress={() => router.push("/scan" as any)} activeOpacity={0.9}>
               <View style={{ flex: 1 }}>
                  <Text style={styles.heroKicker}>Track a package</Text>
                  <Text style={styles.heroTitle}>Scan HBL</Text>
                  <Text style={styles.heroSub}>Barcode, QR or manual entry</Text>
               </View>
               <View style={styles.heroIcon}>
                  <Ionicons name="scan-outline" size={30} color={Colors.primary} />
               </View>
            </TouchableOpacity>

            {/* ── Operations ── */}
            <View style={styles.section}>
               <LumaSectionHeader title="Operations" style={{ marginBottom: 0 }} />
               <View style={styles.grid}>
                  {QUICK_ACTIONS.map((action) => (
                     <TouchableOpacity
                        key={action.key}
                        style={[styles.actionCard, { flex: 1 }]}
                        onPress={() => router.push(action.href as any)}
                        activeOpacity={0.85}
                     >
                        <View style={[styles.actionIcon, { backgroundColor: toneColors[action.tone].bg }]}>
                           <Ionicons name={action.icon} size={22} color={toneColors[action.tone].fg} />
                        </View>
                        <Text style={styles.actionLabel}>{action.title}</Text>
                        <Text style={styles.actionSub}>{action.subtitle}</Text>
                     </TouchableOpacity>
                  ))}
               </View>

               <TouchableOpacity
                  style={styles.rowCard}
                  onPress={() => router.push("/delivery" as any)}
                  activeOpacity={0.85}
               >
                  <View style={[styles.actionIcon, { backgroundColor: toneColors.green.bg, marginBottom: 0 }]}>
                     <Ionicons name="car-outline" size={22} color={toneColors.green.fg} />
                  </View>
                  <View style={{ flex: 1 }}>
                     <Text style={styles.actionLabel}>Entregas</Text>
                     <Text style={styles.actionSub}>Local scanning & proof of delivery</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
               </TouchableOpacity>

               <TouchableOpacity
                  style={styles.rowCard}
                  onPress={() => router.push("/(tabs)/history" as any)}
                  activeOpacity={0.85}
               >
                  <View style={[styles.actionIcon, { backgroundColor: Colors.elevated, marginBottom: 0 }]}>
                     <Ionicons name="time-outline" size={22} color={Colors.textPrimary} />
                  </View>
                  <View style={{ flex: 1 }}>
                     <Text style={styles.actionLabel}>History</Text>
                     <Text style={styles.actionSub}>Recently scanned packages</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
               </TouchableOpacity>
            </View>
         </ScrollView>
      </View>
   );
}

function makeStyles(C: AppColors) {
   return StyleSheet.create({
      container: { flex: 1, backgroundColor: C.bg },
      header: {
         flexDirection: "row",
         alignItems: "center",
         gap: 10,
         paddingHorizontal: Spacing.md + 4,
         paddingTop: Spacing.md,
         paddingBottom: Spacing.lg,
      },
      headerDate: {
         fontSize: 13,
         fontWeight: "600",
         color: C.textMuted,
         textTransform: "uppercase",
         letterSpacing: 0.4,
      },
      headerTitle: { fontSize: 28, fontWeight: "800", color: C.textPrimary, letterSpacing: -0.6, marginTop: 2 },
      iconBtn: {
         ...lumaCardStyle(C),
         width: 40,
         height: 40,
         borderRadius: 20,
         alignItems: "center",
         justifyContent: "center",
      },
      badge: {
         position: "absolute",
         top: -2,
         right: -2,
         minWidth: 18,
         height: 18,
         paddingHorizontal: 4,
         borderRadius: 9,
         backgroundColor: C.red,
         borderWidth: 2,
         borderColor: C.bg,
         alignItems: "center",
         justifyContent: "center",
      },
      badgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
      avatarBtn: {
         width: 40,
         height: 40,
         borderRadius: 20,
         backgroundColor: C.primary,
         alignItems: "center",
         justifyContent: "center",
      },
      avatarText: { color: C.primaryText, fontSize: 16, fontWeight: "700" },
      hero: {
         marginHorizontal: Spacing.md,
         padding: 22,
         borderRadius: Radius.card,
         backgroundColor: C.primary,
         flexDirection: "row",
         alignItems: "center",
         gap: Spacing.md,
         ...Shadows.elevated,
      },
      heroKicker: { color: "rgba(255,255,255,0.75)", fontSize: 13, fontWeight: "600" },
      heroTitle: { color: "#FFFFFF", fontSize: 26, fontWeight: "800", letterSpacing: -0.5, marginTop: 2 },
      heroSub: { color: "rgba(255,255,255,0.8)", fontSize: 13, marginTop: 4 },
      heroIcon: {
         width: 60,
         height: 60,
         borderRadius: 30,
         backgroundColor: "#FFFFFF",
         alignItems: "center",
         justifyContent: "center",
      },
      section: { paddingHorizontal: Spacing.md, marginTop: Spacing.lg + 4, gap: 12 },
      grid: { flexDirection: "row", gap: 12 },
      actionCard: { ...lumaCardStyle(C), padding: 18 },
      rowCard: {
         ...lumaCardStyle(C),
         flexDirection: "row",
         alignItems: "center",
         gap: 14,
         padding: 16,
      },
      actionIcon: {
         width: 44,
         height: 44,
         borderRadius: Radius.lg,
         alignItems: "center",
         justifyContent: "center",
         marginBottom: 14,
      },
      actionLabel: { fontSize: 16, fontWeight: "700", color: C.textPrimary, letterSpacing: -0.2 },
      actionSub: { fontSize: 13, color: C.textMuted, fontWeight: "500", marginTop: 2 },
   });
}
