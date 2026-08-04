import React, { useState, useEffect, useCallback, useRef } from "react";
import {
   View,
   Text,
   StyleSheet,
   TouchableOpacity,
   StatusBar,
   Dimensions,
   Animated,
   Easing,
   ActivityIndicator,
   FlatList,
   Alert,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { Spacing, Radius, AppColors } from "../../constants/theme";
import { useTheme } from "../../hooks/useTheme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { goBackOr } from "../../lib/navigation-back";
import { formatStoredTimestamp } from "../../lib/parse-timestamp";
import { isValidScannedHbl, invalidScannedHblMessage } from "../../lib/validate-hbl";

import {
   addScanHbl,
   getOrphanedScans,
   getStopStats,
   getDeliveryQueueStats,
   removeOrphanScan,
   type ScannedDelivery,
} from "../../services/delivery-db";
import { runDeliverySync, subscribeSyncComplete, isOnline, requestDeliverySync } from "../../services/delivery-sync";
import { invalidateLocalParcelQueries } from "../../hooks/useParcels";
import { packageKeys } from "../../hooks/useTracking";
import { localDeliveryKeys } from "../../hooks/useLocalDelivery";
import { useQueryClient } from "@tanstack/react-query";
import { useDeliverySyncProgress } from "../../hooks/useDeliverySyncProgress";

const { width } = Dimensions.get("window");
const SCAN_SIZE = width * 0.7;

export default function Delivery() {
   const router = useRouter();
   const queryClient = useQueryClient();
   const insets = useSafeAreaInsets();
   const isFocused = useIsFocused();
   const [permission, requestPermission] = useCameraPermissions();
   const { Colors } = useTheme();
   const styles = makeStyles(Colors);

   const [torch, setTorch] = useState(false);
   const [showList, setShowList] = useState(false);
   const [batchScans, setBatchScans] = useState<ScannedDelivery[]>([]);
   const [stats, setStats] = useState({ total: 0, pending: 0, synced: 0, error: 0 });
   const [queueStats, setQueueStats] = useState({ orphans: 0, pendingStops: 0, errorStops: 0 });
   const [isSyncing, setIsSyncing] = useState(false);
   const [online, setOnline] = useState(true);
   const [isSavingScan, setIsSavingScan] = useState(false);
   const { statusLine, photosLine } = useDeliverySyncProgress();

   const [status, setStatus] = useState<{ msg: string; type: "success" | "error" | null }>({
      msg: "",
      type: null,
   });

   const cooldownRef = useRef(false);
   const statusAnim = useRef(new Animated.Value(-100)).current;
   const statusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
   const pulseAnim = useRef(new Animated.Value(1)).current;
   const scanY = useRef(new Animated.Value(0)).current;
   const flashAnim = useRef(new Animated.Value(0)).current;
   const listHeight = useRef(new Animated.Value(0)).current;

   const batchIds = batchScans.map((scan) => scan.id);

   const showStatus = useCallback(
      (msg: string, type: "success" | "error") => {
         if (statusTimer.current) clearTimeout(statusTimer.current);
         setStatus({ msg, type });
         Animated.spring(statusAnim, { toValue: 0, useNativeDriver: true, tension: 50, friction: 7 }).start();
         statusTimer.current = setTimeout(() => {
            Animated.timing(statusAnim, { toValue: -100, duration: 300, useNativeDriver: true }).start(() => {
               setStatus({ msg: "", type: null });
            });
         }, 2500);
      },
      [statusAnim],
   );

   useEffect(() => {
      Animated.loop(
         Animated.sequence([
            Animated.timing(pulseAnim, { toValue: 1.05, duration: 800, useNativeDriver: true }),
            Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
         ]),
      ).start();

      Animated.loop(
         Animated.sequence([
            Animated.timing(scanY, {
               toValue: SCAN_SIZE - 4,
               duration: 2000,
               easing: Easing.inOut(Easing.ease),
               useNativeDriver: true,
            }),
            Animated.timing(scanY, {
               toValue: 0,
               duration: 2000,
               easing: Easing.inOut(Easing.ease),
               useNativeDriver: true,
            }),
         ]),
      ).start();

      return () => {
         if (statusTimer.current) clearTimeout(statusTimer.current);
      };
   }, [pulseAnim, scanY]);

   const refreshData = useCallback(async () => {
      const [orphans, newStats, onlineStatus, queue] = await Promise.all([
         getOrphanedScans(),
         getStopStats(),
         isOnline(),
         getDeliveryQueueStats(),
      ]);
      setBatchScans(orphans);
      setStats(newStats);
      setOnline(onlineStatus);
      setQueueStats(queue);
   }, []);

   useEffect(() => {
      refreshData();
   }, [refreshData]);

   useEffect(() => {
      return subscribeSyncComplete(() => {
         queryClient.invalidateQueries({ queryKey: localDeliveryKeys.all });
         invalidateLocalParcelQueries(queryClient);
         refreshData();
      });
   }, [refreshData, queryClient]);

   useEffect(() => {
      if (isFocused) {
         refreshData();
         requestDeliverySync(true);
      }
   }, [isFocused, refreshData]);

   const handleBarCodeScanned = async ({ data }: { data: string }) => {
      if (cooldownRef.current || isSavingScan || showList) return;
      cooldownRef.current = true;
      setIsSavingScan(true);

      const hbl = data.trim();
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(console.error);

      if (!isValidScannedHbl(hbl)) {
         await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(console.error);
         showStatus(invalidScannedHblMessage(hbl), "error");
         setIsSavingScan(false);
         setTimeout(() => {
            cooldownRef.current = false;
         }, 1200);
         return;
      }

      const newId = await addScanHbl(hbl);

      if (newId) {
         invalidateLocalParcelQueries(queryClient);
         queryClient.invalidateQueries({ queryKey: packageKeys.all });
         queryClient.invalidateQueries({ queryKey: localDeliveryKeys.all });
         await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(console.error);
         showStatus(`Added: ${hbl}`, "success");
         Animated.sequence([
            Animated.timing(flashAnim, { toValue: 0.8, duration: 100, useNativeDriver: true }),
            Animated.timing(flashAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
         ]).start();
      } else {
         await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(console.error);
         showStatus(`Already scanned: ${hbl}`, "error");
      }

      await refreshData();
      setIsSavingScan(false);

      setTimeout(() => {
         cooldownRef.current = false;
      }, 1200);
   };

   const handleSync = async () => {
      if (isSyncing) return;
      setIsSyncing(true);
      try {
         await runDeliverySync();
         await refreshData();
         await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(console.error);
         showStatus("Sync complete", "success");
      } catch {
         await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(console.error);
         showStatus("Sync failed", "error");
      } finally {
         setIsSyncing(false);
      }
   };

   const toggleList = () => {
      const toValue = showList ? 0 : 1;
      setShowList(!showList);
      Animated.spring(listHeight, {
         toValue,
         useNativeDriver: false,
         friction: 8,
         tension: 40,
      }).start();
   };

   const handleRemoveScan = (scan: ScannedDelivery): void => {
      Alert.alert("Remove scan", `Remove ${scan.hbl} from this stop?`, [
         { text: "Cancel", style: "cancel" },
         {
            text: "Remove",
            style: "destructive",
            onPress: async () => {
               const removed = await removeOrphanScan(scan.id);
               if (!removed) {
                  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(console.error);
                  showStatus("Could not remove — package already has proof", "error");
                  return;
               }
               invalidateLocalParcelQueries(queryClient);
               queryClient.invalidateQueries({ queryKey: packageKeys.all });
               queryClient.invalidateQueries({ queryKey: localDeliveryKeys.all });
               await refreshData();
               await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(console.error);
               showStatus(`Removed: ${scan.hbl}`, "success");
            },
         },
      ]);
   };

   const pendingSyncCount = stats.pending + stats.error;
   const modeBadgeColor = online ? Colors.green : Colors.amber;

   if (!permission) return <View style={styles.container} />;

   if (!permission.granted) {
      return (
         <View style={styles.permWrap}>
            <Text style={styles.permTitle}>Camera Access Required</Text>
            <Text style={styles.permSub}>
               We need the camera to scan packages. Location is requested when you take delivery photos.
            </Text>
            <TouchableOpacity onPress={requestPermission} style={styles.permBtn}>
               <Text style={styles.permBtnText}>Allow Camera</Text>
            </TouchableOpacity>
         </View>
      );
   }

   return (
      <View style={styles.container}>
         <StatusBar barStyle="light-content" translucent />

         <Animated.View pointerEvents="none" style={[styles.flashOverlay, { opacity: flashAnim }]} />

         <Animated.View
            style={[
               styles.statusBanner,
               {
                  transform: [{ translateY: statusAnim }],
                  backgroundColor: status.type === "error" ? Colors.red : Colors.green,
                  paddingTop: insets.top + 8,
               },
            ]}
         >
            <Ionicons
               name={status.type === "error" ? "alert-circle" : "checkmark-circle"}
               size={20}
               color="#fff"
            />
            <Text style={styles.statusText}>{status.msg}</Text>
         </Animated.View>

         {isFocused && (
            <CameraView
               style={styles.camera}
               facing="back"
               enableTorch={torch}
               onBarcodeScanned={showList ? undefined : handleBarCodeScanned}
               barcodeScannerSettings={{ barcodeTypes: ["qr", "code128", "code39", "ean13", "pdf417"] }}
            />
         )}

         <View style={styles.overlay}>
            <View style={styles.overlayTop}>
               <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
            </View>
            <View style={styles.overlayMiddle}>
               <View style={styles.overlaySide} />
               <Animated.View style={[styles.scanWindow, { transform: [{ scale: pulseAnim }] }]}>
                  {[
                     { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 16 },
                     { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 16 },
                     { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 16 },
                     { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 16 },
                  ].map((corner, index) => (
                     <View key={index} style={[styles.corner, corner as object, { borderColor: "#FFFFFF" }]} />
                  ))}
                  <Animated.View style={[styles.scanLine, { transform: [{ translateY: scanY }] }]}>
                     <LinearGradient
                        colors={["transparent", Colors.green + "CC", "transparent"]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.scanLineInner}
                     />
                  </Animated.View>

                  {isSavingScan && (
                     <View style={styles.scanBusyOverlay}>
                        <ActivityIndicator color={Colors.green} size="large" />
                     </View>
                  )}
               </Animated.View>
               <View style={styles.overlaySide} />
            </View>
            <View style={styles.overlayBottom}>
               <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
            </View>
         </View>

         <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
            <BlurView intensity={60} tint="dark" style={styles.topBarBlur}>
               <View style={styles.topBarRow}>
                  <TouchableOpacity style={styles.iconBtn} onPress={() => goBackOr(router, "/")}>
                     <Ionicons name="close" size={24} color="#fff" />
                  </TouchableOpacity>
                  <View style={styles.topBarCenter}>
                     <Text style={styles.topBarTitle}>Entregas</Text>
                     <View style={[styles.modeBadge, { backgroundColor: modeBadgeColor }]}>
                        <Ionicons name={online ? "cloud-upload" : "cloud-offline"} size={12} color="#fff" />
                        <Text style={styles.modeBadgeText}>{online ? "Online" : "Offline"}</Text>
                     </View>
                  </View>
                  <TouchableOpacity
                     style={[styles.iconBtn, torch && styles.iconBtnActive]}
                     onPress={() => setTorch((value) => !value)}
                  >
                     <Ionicons name={torch ? "flash" : "flash-outline"} size={20} color={torch ? Colors.bg : "#fff"} />
                  </TouchableOpacity>
               </View>
            </BlurView>
         </View>

         <View style={[styles.bottomArea, { paddingBottom: insets.bottom + 16 }]}>
            <TouchableOpacity style={styles.statsCard} activeOpacity={0.9} onPress={toggleList}>
               <BlurView intensity={80} tint="dark" style={styles.statsBlur}>
                  <View style={styles.statsRow}>
                     <View style={styles.statItem}>
                        <Text style={styles.statVal}>{batchScans.length}</Text>
                        <Text style={styles.statLab}>This Stop</Text>
                     </View>
                     <View style={styles.statDivider} />
                     <TouchableOpacity
                        style={styles.statItem}
                        activeOpacity={pendingSyncCount > 0 ? 0.7 : 1}
                        onPress={pendingSyncCount > 0 ? handleSync : undefined}
                        disabled={pendingSyncCount === 0 || isSyncing}
                     >
                        {isSyncing ? (
                           <ActivityIndicator color="#fff" size="small" />
                        ) : (
                           <Text style={[styles.statVal, pendingSyncCount > 0 && { color: Colors.amber }]}>
                              {pendingSyncCount}
                           </Text>
                        )}
                        <Text style={styles.statLab}>
                           {isSyncing ? "Syncing…" : pendingSyncCount > 0 ? "Tap to Sync" : "Synced"}
                        </Text>
                     </TouchableOpacity>
                  </View>
                  <View style={styles.listToggleIndicator}>
                     <Text style={styles.listToggleLabel}>Tap to view list</Text>
                     <Ionicons name={showList ? "chevron-down" : "chevron-up"} size={16} color="rgba(255,255,255,0.4)" />
                  </View>
               </BlurView>
            </TouchableOpacity>

            {batchScans.length > 0 && (
               <TouchableOpacity
                  style={styles.proofBtn}
                  activeOpacity={0.9}
                  onPress={() =>
                     router.push({ pathname: "/delivery/proof", params: { ids: JSON.stringify(batchIds) } })
                  }
               >
                  <Ionicons name="camera" size={18} color="#000" />
                  <Text style={styles.proofBtnText}>Take Proof</Text>
               </TouchableOpacity>
            )}

            <View style={styles.hintBox}>
               <Ionicons name="information-circle-outline" size={16} color="rgba(255,255,255,0.5)" />
               <Text style={styles.hintText}>
                  {online
                     ? "Scans save locally and sync when proof is uploaded."
                     : "Offline mode — scans are saved on this device."}
               </Text>
            </View>

            {(statusLine || photosLine || queueStats.pendingStops > 0 || queueStats.errorStops > 0) && (
               <Text style={styles.queueHint}>
                  {statusLine}
                  {statusLine && photosLine ? "\n" : ""}
                  {photosLine}
                  {!statusLine && !photosLine && queueStats.pendingStops > 0
                     ? `${queueStats.pendingStops} stop(s) waiting to sync`
                     : null}
                  {!statusLine && !photosLine && queueStats.pendingStops > 0 && queueStats.errorStops > 0
                     ? " · "
                     : null}
                  {!statusLine && !photosLine && queueStats.errorStops > 0 ? `${queueStats.errorStops} failed` : null}
               </Text>
            )}
         </View>

         {showList && (
            <Animated.View
               style={[
                  styles.scannedListContainer,
                  {
                     height: listHeight.interpolate({ inputRange: [0, 1], outputRange: [0, 420] }),
                     opacity: listHeight,
                  },
               ]}
            >
               <BlurView intensity={95} tint="light" style={styles.listBlur}>
                  <View style={styles.listHeader}>
                     <Text style={styles.listTitle}>Scanned Packages</Text>
                     <TouchableOpacity onPress={toggleList} style={styles.listClose}>
                        <Ionicons name="close" size={24} color={Colors.textPrimary} />
                     </TouchableOpacity>
                  </View>
                  <FlatList
                     data={batchScans}
                     keyExtractor={(item) => String(item.id)}
                     ListEmptyComponent={
                        <View style={styles.emptyList}>
                           <Text style={styles.emptyListText}>No packages scanned yet</Text>
                        </View>
                     }
                     renderItem={({ item }) => (
                        <View style={[styles.scanItem, { backgroundColor: Colors.elevated }]}>
                           <View style={[styles.statusLine, { backgroundColor: Colors.green }]} />
                           <View style={styles.scanItemContent}>
                              <Text style={styles.scanHbl}>{item.hbl}</Text>
                              <Text style={styles.scanDetails} numberOfLines={1}>
                                 {formatStoredTimestamp(item.scanned_at) || "Just scanned"}
                              </Text>
                           </View>
                           <TouchableOpacity
                              style={[styles.scanRemoveBtn, { backgroundColor: Colors.redDim }]}
                              onPress={() => handleRemoveScan(item)}
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                              accessibilityLabel={`Remove ${item.hbl}`}
                           >
                              <Ionicons name="trash-outline" size={17} color={Colors.red} />
                           </TouchableOpacity>
                        </View>
                     )}
                     contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 16 }}
                  />
               </BlurView>
            </Animated.View>
         )}
      </View>
   );
}

function makeStyles(Colors: AppColors) {
   return StyleSheet.create({
      container: { flex: 1, backgroundColor: "#000" },
      camera: { flex: 1 },
      flashOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "#fff", zIndex: 30 },

      permWrap: {
         flex: 1,
         alignItems: "center",
         justifyContent: "center",
         backgroundColor: Colors.bg,
         gap: 12,
         paddingHorizontal: 40,
      },
      permTitle: { color: Colors.textPrimary, fontSize: 18, fontWeight: "700" },
      permSub: { color: Colors.textSecondary, fontSize: 14, textAlign: "center", lineHeight: 22 },
      permBtn: { backgroundColor: Colors.primary, paddingHorizontal: 30, paddingVertical: 15, borderRadius: 999, marginTop: 8 },
      permBtnText: { color: Colors.primaryText, fontWeight: "800" },

      statusBanner: {
         position: "absolute",
         top: 0,
         left: 0,
         right: 0,
         zIndex: 100,
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         gap: 8,
         paddingBottom: 12,
         shadowColor: "#000",
         shadowOffset: { width: 0, height: 4 },
         shadowOpacity: 0.3,
         shadowRadius: 5,
         elevation: 10,
      },
      statusText: { color: "#fff", fontWeight: "800", fontSize: 14, textAlign: "center" },

      overlay: { ...StyleSheet.absoluteFillObject },
      overlayTop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
      overlayMiddle: { flexDirection: "row", height: SCAN_SIZE },
      overlaySide: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
      overlayBottom: { flex: 1.5, backgroundColor: "rgba(0,0,0,0.5)" },
      scanWindow: { width: SCAN_SIZE, height: SCAN_SIZE, position: "relative", overflow: "hidden" },
      corner: { position: "absolute", width: 32, height: 32, zIndex: 2 },
      scanLine: { position: "absolute", left: 8, right: 8, height: 3, zIndex: 1 },
      scanLineInner: { flex: 1, height: 3, borderRadius: 2 },
      scanBusyOverlay: {
         ...StyleSheet.absoluteFillObject,
         backgroundColor: "rgba(0,0,0,0.4)",
         alignItems: "center",
         justifyContent: "center",
      },

      topBar: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
      topBarBlur: { overflow: "hidden" },
      topBarRow: {
         flexDirection: "row",
         justifyContent: "space-between",
         alignItems: "center",
         paddingHorizontal: Spacing.md,
         paddingVertical: 12,
      },
      topBarCenter: { alignItems: "center" },
      topBarTitle: { color: "#fff", fontSize: 18, fontWeight: "800" },
      modeBadge: {
         flexDirection: "row",
         alignItems: "center",
         paddingHorizontal: 8,
         paddingVertical: 2,
         borderRadius: 10,
         marginTop: 4,
         gap: 4,
      },
      modeBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800", textTransform: "uppercase" },
      iconBtn: {
         width: 44,
         height: 44,
         borderRadius: 999,
         backgroundColor: "rgba(255,255,255,0.15)",
         alignItems: "center",
         justifyContent: "center",
      },
      iconBtnActive: { backgroundColor: "#FFFFFF" },

      bottomArea: { position: "absolute", bottom: 0, left: 0, right: 0, paddingHorizontal: 16, zIndex: 20 },
      statsCard: { borderRadius: 24, overflow: "hidden", marginBottom: 12 },
      statsBlur: { padding: 20 },
      statsRow: { flexDirection: "row", alignItems: "center" },
      statItem: { flex: 1, alignItems: "center" },
      statVal: { fontSize: 24, fontWeight: "900", color: "#fff" },
      statLab: {
         fontSize: 10,
         color: "rgba(255,255,255,0.6)",
         fontWeight: "700",
         textTransform: "uppercase",
         marginTop: 4,
      },
      statDivider: { width: 1, height: 30, backgroundColor: "rgba(255,255,255,0.1)" },
      listToggleIndicator: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 12, gap: 6 },
      listToggleLabel: { color: "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: "600" },

      proofBtn: {
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         gap: 8,
         backgroundColor: Colors.primary,
         borderRadius: Radius.pill,
         paddingVertical: 14,
         marginBottom: 12,
      },
      proofBtnText: { color: Colors.primaryText, fontSize: 15, fontWeight: "800" },

      hintBox: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
      hintText: { color: "rgba(255,255,255,0.5)", fontSize: 13, fontWeight: "500", flexShrink: 1 },
      queueHint: {
         color: "rgba(255,255,255,0.45)",
         fontSize: 11,
         fontWeight: "600",
         textAlign: "center",
         marginTop: 8,
      },

      scannedListContainer: {
         position: "absolute",
         bottom: 0,
         left: 0,
         right: 0,
         zIndex: 40,
         borderTopLeftRadius: 32,
         borderTopRightRadius: 32,
         overflow: "hidden",
      },
      listBlur: { flex: 1 },
      listHeader: {
         flexDirection: "row",
         justifyContent: "space-between",
         alignItems: "center",
         padding: 20,
         borderBottomWidth: 1,
         borderBottomColor: Colors.cardBorder,
      },
      listTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary },
      listClose: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
      scanItem: { flexDirection: "row", alignItems: "center", padding: 12, borderRadius: 16, marginBottom: 8, gap: 12 },
      statusLine: { width: 4, height: "70%", borderRadius: 2 },
      scanItemContent: { flex: 1 },
      scanHbl: { fontSize: 15, fontWeight: "700", color: Colors.textPrimary },
      scanDetails: { fontSize: 12, marginTop: 2, color: Colors.textMuted },
      scanRemoveBtn: {
         width: 34,
         height: 34,
         borderRadius: Radius.sm,
         alignItems: "center",
         justifyContent: "center",
      },
      emptyList: { alignItems: "center", paddingVertical: 32 },
      emptyListText: { color: Colors.textSecondary, fontWeight: "600" },
   });
}
