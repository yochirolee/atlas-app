import React, { useState } from "react";
import {
   View,
   Text,
   StyleSheet,
   LayoutAnimation,
   Image,
   FlatList,
   Pressable,
} from "react-native";
import { Spacing, Radius, AppColors } from "../constants/theme";
import { useTheme } from "../hooks/useTheme";
import { getStatusConfig, normalizeStatusKey, type StatusKey } from "../constants/status";
import { parseStoredTimestamp } from "../lib/parse-timestamp";
import type { ComponentProps } from "react";
import { Ionicons } from "@expo/vector-icons";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

function resolveOrderId(item: { order_id?: number; order?: { id?: number } }): number | null {
   const id = item.order_id ?? item.order?.id;
   if (id == null || id <= 0) return null;
   return id;
}

function resolveTrackingNumber(item: { tracking_number?: string; hbl?: string }): string {
   const hbl = (item.tracking_number ?? item.hbl ?? "").trim();
   return hbl || "No tracking #";
}

function formatItemDate(item: { scanned_at?: string; created_at?: string }): string | null {
   const raw = item.scanned_at ?? item.created_at;
   if (!raw) return null;
   const date = parseStoredTimestamp(raw);
   if (Number.isNaN(date.getTime())) return null;
   return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function placeName(value: unknown): string | null {
   if (value == null) return null;
   if (typeof value === "string") {
      const trimmed = value.trim();
      return trimmed || null;
   }
   if (typeof value === "object" && value !== null && "name" in value) {
      const name = (value as { name?: unknown }).name;
      return typeof name === "string" && name.trim() ? name.trim() : null;
   }
   return null;
}

function resolveDescription(item: any): string | null {
   const candidates = [
      item.description,
      item.parcel?.description,
      item.order?.description,
      item.enrichment?.description,
   ];
   for (const value of candidates) {
      if (typeof value === "string" && value.trim()) return value.trim();
   }
   return null;
}

function resolveCity(item: any): string | null {
   return (
      placeName(item.order?.receiver?.city) ||
      placeName(item.receiver?.city) ||
      placeName(item.city) ||
      null
   );
}

function resolveProvince(item: any): string | null {
   return (
      placeName(item.order?.receiver?.province) ||
      placeName(item.receiver?.province) ||
      placeName(item.province) ||
      null
   );
}

export type HistoryItemType = "parcel" | "stop";

export interface HistoryRowProps {
   item: any;
   type: HistoryItemType;
   onPress?: () => void;
}

export function HistoryRow({ item, type, onPress }: HistoryRowProps): React.JSX.Element {
   const [expanded, setExpanded] = useState(false);
   const { Colors } = useTheme();
   const styles = makeStyles(Colors);

   let status: StatusKey = "PENDING";
   if (type === "stop") {
      const stopStatus = item.status?.toUpperCase();
      if (stopStatus === "SYNCED") status = "DELIVERED";
      else if (stopStatus === "SYNCING") status = "SYNCING";
      else if (stopStatus === "PARTIAL") status = "PARTIAL";
      else if (stopStatus === "FAILED") status = "ERROR";
      else status = "PENDING_SYNC";
   } else {
      const normalized = normalizeStatusKey(item.status);
      status = normalized === "DEFAULT" ? "PENDING" : normalized;
   }

   const config = getStatusConfig(status);
   const orderId = resolveOrderId(item);
   const trackingNumber = resolveTrackingNumber(item);
   const dateLabel = formatItemDate(item);
   const syncLabel = typeof item.syncLabel === "string" ? item.syncLabel : null;
   const description = resolveDescription(item);
   const city = resolveCity(item);
   const province = resolveProvince(item);

   const locationLabel = [city, province].filter(Boolean).join(", ");

   const metaParts: string[] = [];
   if (type === "stop") {
      metaParts.push(`${item.scans?.length || 0} packages`);
      metaParts.push(`${item.photos?.length || 0} photos`);
   } else if (locationLabel) {
      metaParts.push(locationLabel);
   } else if (item.isLocal && item.status === "DELIVERED" && item.stop_status === "partial") {
      metaParts.push("Entregado · fotos pendientes");
   } else if (item.isLocal && syncLabel) {
      metaParts.push(syncLabel);
   } else if (item.isLocal) {
      metaParts.push("Este dispositivo");
   }

   const title = type === "stop" ? `${item.scans?.length || 0} Packages` : trackingNumber;
   const primarySubtitle =
      type === "stop"
         ? "Delivery stop"
         : description || (item.isLocal ? syncLabel || "Entrega local" : "Sin descripción");

   const handlePress = (): void => {
      if (type === "stop") {
         LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
         setExpanded(!expanded);
         return;
      }
      onPress?.();
   };

   return (
      <View>
         <Pressable
            onPress={handlePress}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
         >
            <View style={[styles.avatar, { backgroundColor: config.color + "18" }]}>
               <Ionicons name={config.icon as IoniconName} size={18} color={config.color} />
            </View>

            <View style={styles.textCol}>
               <Text style={styles.title} numberOfLines={1}>
                  {title}
               </Text>

               <Text
                  style={[
                     styles.description,
                     !description && type === "parcel" && styles.descriptionMuted,
                  ]}
                  numberOfLines={2}
               >
                  {primarySubtitle}
               </Text>

               {metaParts.length > 0 ? (
                  <Text style={styles.meta} numberOfLines={1}>
                     {metaParts.join(" · ")}
                  </Text>
               ) : null}
            </View>

            <View style={styles.trailing}>
               <View style={styles.trailingCol}>
                  {type === "parcel" && orderId != null ? (
                     <Text style={styles.orderText} numberOfLines={1}>
                        #{orderId}
                     </Text>
                  ) : null}
                  <View
                     style={[
                        styles.statusBadge,
                        { borderColor: Colors.cardBorder, backgroundColor: Colors.elevated },
                     ]}
                  >
                     <View style={[styles.statusDot, { backgroundColor: config.color }]} />
                     <Text style={[styles.statusBadgeText, { color: Colors.textSecondary }]}>
                        {config.label}
                     </Text>
                  </View>
                  {dateLabel ? <Text style={styles.dateText}>{dateLabel}</Text> : null}
               </View>
               <View style={styles.chevronSlot}>
                  <Ionicons
                     name={
                        type === "stop" ? (expanded ? "chevron-up" : "chevron-down") : "chevron-forward"
                     }
                     size={16}
                     color={Colors.textMuted}
                  />
               </View>
            </View>
         </Pressable>

         {expanded && type === "stop" ? (
            <View style={styles.expandedContent}>
               <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>LOCATION</Text>
                  <Text style={styles.detailValue}>
                     {item.latitude?.toFixed(6)}, {item.longitude?.toFixed(6)}
                  </Text>
               </View>
               <View style={styles.hblList}>
                  <Text style={styles.detailLabel}>PACKAGES</Text>
                  <View style={styles.hblPills}>
                     {item.scans?.map((s: any) => (
                        <View key={s.id} style={styles.hblPill}>
                           <Text style={styles.hblPillText}>{s.hbl}</Text>
                        </View>
                     ))}
                  </View>
               </View>
               {item.photos?.length > 0 ? (
                  <View style={styles.photoWrap}>
                     <Text style={styles.detailLabel}>PHOTO PROOF ({item.photos.length})</Text>
                     <FlatList
                        horizontal
                        data={item.photos}
                        keyExtractor={(p, i) => i.toString()}
                        showsHorizontalScrollIndicator={false}
                        renderItem={({ item: p }) => <Image source={{ uri: p }} style={styles.photoThumb} />}
                        contentContainerStyle={{ gap: 10, marginTop: 8 }}
                     />
                  </View>
               ) : null}
            </View>
         ) : null}
      </View>
   );
}

function makeStyles(C: AppColors) {
   return StyleSheet.create({
      row: {
         flexDirection: "row",
         alignItems: "center",
         paddingVertical: 12,
         paddingHorizontal: 4,
         gap: 12,
         minHeight: 72,
      },
      rowPressed: {
         opacity: 0.72,
      },
      avatar: {
         width: 40,
         height: 40,
         borderRadius: 20,
         alignItems: "center",
         justifyContent: "center",
      },
      textCol: {
         flex: 1,
         minWidth: 0,
         gap: 2,
         paddingRight: 8,
      },
      title: {
         fontSize: 17,
         fontWeight: "600",
         letterSpacing: -0.2,
         color: C.textPrimary,
      },
      orderText: {
         fontSize: 13,
         fontWeight: "500",
         color: C.textMuted,
         textAlign: "right",
         letterSpacing: -0.08,
      },
      trailing: {
         flexDirection: "row",
         alignItems: "center",
         flexShrink: 0,
         gap: 4,
      },
      trailingCol: {
         alignItems: "flex-end",
         justifyContent: "flex-start",
         gap: 4,
         minWidth: 72,
      },
      chevronSlot: {
         width: 18,
         alignItems: "center",
         justifyContent: "center",
      },
      statusBadge: {
         flexDirection: "row",
         alignItems: "center",
         gap: 4,
         paddingHorizontal: 7,
         paddingVertical: 2,
         borderRadius: Radius.pill,
         borderWidth: StyleSheet.hairlineWidth,
      },
      statusDot: {
         width: 5,
         height: 5,
         borderRadius: 3,
      },
      statusBadgeText: {
         fontSize: 9,
         fontWeight: "700",
         textTransform: "uppercase",
         letterSpacing: 0.2,
      },
      description: {
         fontSize: 15,
         fontWeight: "400",
         lineHeight: 20,
         letterSpacing: -0.1,
         color: C.textSecondary,
      },
      descriptionMuted: {
         color: C.textMuted,
         fontStyle: "italic",
      },
      meta: {
         fontSize: 13,
         fontWeight: "400",
         color: C.textMuted,
         letterSpacing: -0.08,
         marginTop: 1,
      },
      dateText: {
         fontSize: 13,
         fontWeight: "400",
         color: C.textMuted,
         textAlign: "right",
      },
      expandedContent: {
         marginLeft: 52,
         marginBottom: Spacing.md,
         gap: Spacing.md,
         paddingRight: 8,
      },
      detailItem: { gap: 4 },
      detailLabel: { fontSize: 10, fontWeight: "700", letterSpacing: 1, color: C.textMuted },
      detailValue: { fontSize: 13, fontWeight: "600", color: C.textSecondary },
      hblList: { gap: 6 },
      hblPills: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
      hblPill: {
         paddingHorizontal: 10,
         paddingVertical: 4,
         borderRadius: 999,
         backgroundColor: C.elevated,
         borderWidth: StyleSheet.hairlineWidth,
         borderColor: C.cardBorder,
      },
      hblPillText: { fontSize: 11, fontWeight: "600", color: C.textSecondary },
      photoWrap: { gap: 4 },
      photoThumb: { width: 100, height: 130, borderRadius: Radius.sm },
   });
}
