import React, { useState, useRef, useEffect, useCallback } from "react";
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
   Modal,
   Pressable,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, useLocalSearchParams } from "expo-router";
import { goBackOr } from "../../lib/navigation-back";
import { BlurView } from "expo-blur";
import { Spacing, Radius, Shadows, AppColors } from "../../constants/theme";
import { useTheme } from "../../hooks/useTheme";
import { useScannerChrome } from "../../hooks/useScannerChrome";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import api from "../../services/api";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { LumaListRow } from "../../components/luma-ui";
import {
   errorReasonLabel,
   extractAgencyName,
   extractParcelDescription,
   extractParcelWeight,
   formatTotalWeight,
   type ReceiveDraftScan,
   type ReceiveErrorReason,
} from "../../lib/dispatch-receive-draft";
import { playScanError, playScanSuccess, preloadScanSounds } from "../../lib/scan-sounds";

const { width } = Dimensions.get("window");
const SCAN_SIZE = width * 0.7;

type ListTab = "valid" | "errors";

interface ScanErrorEntry {
   tracking_number: string;
   scanned_at: number;
   error_reason: ReceiveErrorReason;
   message?: string;
}

function parcelRows(payload: any): any[] {
   return (
      payload?.rows ||
      payload?.data?.rows ||
      payload?.parcels ||
      (Array.isArray(payload?.data) ? payload.data : null) ||
      (Array.isArray(payload) ? payload : []) ||
      []
   );
}

export default function DispatchCreateScanner(): React.JSX.Element {
   const { id } = useLocalSearchParams<{ id: string }>();
   const dispatchId = parseInt(id);

   const router = useRouter();
   const insets = useSafeAreaInsets();
   const queryClient = useQueryClient();
   const { Colors } = useTheme();
   const chrome = useScannerChrome();
   const styles = makeStyles(Colors, chrome);
   const [permission, requestPermission] = useCameraPermissions();
   const [torch, setTorch] = useState(false);
   const [showList, setShowList] = useState(false);
   const [listTab, setListTab] = useState<ListTab>("valid");
   const [scanErrors, setScanErrors] = useState<ScanErrorEntry[]>([]);

   const [status, setStatus] = useState<{ msg: string; type: "success" | "error" | null }>({
      msg: "",
      type: null,
   });
   const statusAnim = useRef(new Animated.Value(-100)).current;
   const statusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

   const { data: dispatchParcels, isLoading: loadingParcels } = useQuery({
      queryKey: ["dispatch-parcels", dispatchId],
      queryFn: () => api.dispatch.getParcelsByDispatchId(dispatchId, 0, 2000),
   });

   const parcelsList = parcelRows(dispatchParcels);
   const parcelsForWeight: ReceiveDraftScan[] = parcelsList.map((p) => ({
      tracking_number: String(p.tracking_number || p.hbl || ""),
      scanned_at: 0,
      expected: true,
      kind: "valid" as const,
      description: extractParcelDescription(p),
      weight: extractParcelWeight(p),
      agency_name: extractAgencyName(p),
   }));
   const parcelCount = parcelsList.length;
   const totalWeightLabel = formatTotalWeight(parcelsForWeight);
   const errorCount = scanErrors.length;

   const pushError = useCallback((tn: string, error_reason: ReceiveErrorReason, message?: string) => {
      setScanErrors((prev) => {
         if (prev.some((e) => e.tracking_number === tn && e.error_reason === error_reason)) {
            return prev;
         }
         return [
            {
               tracking_number: tn,
               scanned_at: Date.now(),
               error_reason,
               message,
            },
            ...prev,
         ];
      });
   }, []);

   const scanMutation = useMutation({
      mutationFn: (scannedValue: string) => api.dispatch.addParcelByScan(dispatchId, scannedValue),
      onSuccess: (data: any) => {
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(console.error);
         void playScanSuccess();
         queryClient.invalidateQueries({ queryKey: ["dispatch-parcels", dispatchId] });
         showStatus(`Added: ${data?.hbl || data?.tracking_number || "Parcel"}`, "success");

         Animated.sequence([
            Animated.timing(flashAnim, { toValue: 0.8, duration: 100, useNativeDriver: true }),
            Animated.timing(flashAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
         ]).start();
      },
      onError: (err: any, scannedValue: string) => {
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(console.error);
         void playScanError();
         const errMsg = err?.response?.data?.message || "Error adding parcel";
         const tn = String(scannedValue || "")
            .trim()
            .toUpperCase() || "UNKNOWN";
         const reason: ReceiveErrorReason =
            /already|duplicate|exists/i.test(errMsg) ? "duplicate" : "no_parcel_data";
         pushError(tn, reason, errMsg);
         showStatus(errMsg, "error");
      },
      onSettled: () => {
         setTimeout(() => {
            scannedDebounce.current = false;
         }, 1200);
      },
   });

   const removeMutation = useMutation({
      mutationFn: (trackingNumber: string) => api.dispatch.removeParcel(dispatchId, trackingNumber),
      onSuccess: () => {
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(console.error);
         void playScanSuccess();
         queryClient.invalidateQueries({ queryKey: ["dispatch-parcels", dispatchId] });
         showStatus("Parcel removed", "success");
      },
      onError: (err: any) => {
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(console.error);
         void playScanError();
         const errMsg = err?.response?.data?.message || "Failed to remove parcel";
         showStatus(errMsg, "error");
      },
   });

   const finalizeMutation = useMutation({
      mutationFn: () => api.dispatch.finalizeCreate(dispatchId),
      onSuccess: () => {
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(console.error);
         void playScanSuccess();
         queryClient.invalidateQueries({ queryKey: ["dispatches"] });
         queryClient.invalidateQueries({ queryKey: ["dispatch-parcels", dispatchId] });
         Alert.alert("Dispatch ready", `Dispatch #${dispatchId} was finalized with ${parcelCount} parcel(s).`, [
            { text: "OK", onPress: () => goBackOr(router, "/dispatches") },
         ]);
      },
      onError: (err: any) => {
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(console.error);
         void playScanError();
         const errMsg = err?.response?.data?.message || "Could not finalize dispatch";
         showStatus(errMsg, "error");
      },
   });

   const pulseAnim = useRef(new Animated.Value(1)).current;
   const scanY = useRef(new Animated.Value(0)).current;
   const flashAnim = useRef(new Animated.Value(0)).current;
   const scannedDebounce = useRef(false);

   useEffect(() => {
      void preloadScanSounds();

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
   }, []);

   const handleBarCodeScanned = async ({ data }: { data: string }): Promise<void> => {
      if (scannedDebounce.current || scanMutation.isPending) return;
      scannedDebounce.current = true;

      const scannedValue = data.trim();
      if (!scannedValue) {
         scannedDebounce.current = false;
         return;
      }

      const normalized = scannedValue.toUpperCase();
      const alreadyOnDispatch = parcelsList.some((p) => {
         const key = String(p.tracking_number || p.hbl || "")
            .trim()
            .toUpperCase();
         return key === normalized;
      });
      if (alreadyOnDispatch) {
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(console.error);
         void playScanError();
         pushError(normalized, "duplicate", "Already on this dispatch");
         showStatus(`${normalized} already on dispatch`, "error");
         setTimeout(() => {
            scannedDebounce.current = false;
         }, 800);
         return;
      }

      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(console.error);
      scanMutation.mutate(scannedValue);
   };

   const removeError = (tn: string): void => {
      setScanErrors((prev) => prev.filter((e) => e.tracking_number !== tn));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(console.error);
   };

   const openSheet = (tab: ListTab): void => {
      setListTab(tab);
      setShowList(true);
   };

   const handleFinalize = (): void => {
      if (parcelCount === 0 || finalizeMutation.isPending) return;
      const weightPart = totalWeightLabel !== "—" ? ` · ${totalWeightLabel} lbs` : "";
      const errorPart = errorCount > 0 ? `\n${errorCount} scan error(s) will not block finalize.` : "";
      Alert.alert(
         "Finalize dispatch",
         `Finalize Dispatch #${dispatchId} with ${parcelCount} parcel(s)${weightPart}?${errorPart}`,
         [
            { text: "Cancel", style: "cancel" },
            { text: "Finalize", onPress: () => finalizeMutation.mutate() },
         ],
      );
   };

   if (!permission) return <View style={styles.container} />;
   if (!permission.granted) {
      return (
         <View style={styles.permWrap}>
            <Text style={{ color: Colors.textPrimary, fontSize: 18, fontWeight: "700" }}>Camera Access Required</Text>
            <TouchableOpacity onPress={requestPermission} style={styles.permBtn}>
               <Text style={styles.permBtnText}>Allow Camera</Text>
            </TouchableOpacity>
         </View>
      );
   }

   return (
      <View style={styles.container}>
         <StatusBar barStyle={chrome.statusBarStyle} />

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
            <Ionicons name={status.type === "error" ? "alert-circle" : "checkmark-circle"} size={20} color="#fff" />
            <Text style={styles.statusBannerText}>{status.msg}</Text>
         </Animated.View>

         <CameraView
            style={styles.camera}
            facing="back"
            enableTorch={torch}
            onBarcodeScanned={showList ? undefined : handleBarCodeScanned}
            barcodeScannerSettings={{ barcodeTypes: ["qr", "code128", "code39", "ean13", "pdf417"] }}
         />

         <View style={styles.overlay} pointerEvents="none">
            <View style={styles.overlayTop} />
            <View style={styles.overlayMiddle}>
               <View style={styles.overlaySide} />
               <Animated.View style={[styles.scanWindow, { transform: [{ scale: pulseAnim }] }]}>
                  {[
                     { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 16 },
                     { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 16 },
                     { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 16 },
                     { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 16 },
                  ].map((c, i) => (
                     <View key={i} style={[styles.corner, c as any, { borderColor: "#FFFFFF" }]} />
                  ))}
                  <Animated.View style={[styles.scanLine, { transform: [{ translateY: scanY }] }]}>
                     <LinearGradient
                        colors={["transparent", Colors.green + "CC", "transparent"]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.scanLineInner}
                     />
                  </Animated.View>

                  {scanMutation.isPending && (
                     <View
                        style={[
                           StyleSheet.absoluteFill,
                           { backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center" },
                        ]}
                     >
                        <ActivityIndicator color={Colors.green} size="large" />
                     </View>
                  )}
               </Animated.View>
               <View style={styles.overlaySide} />
            </View>
            <View style={styles.overlayBottom} />
         </View>

         <View style={styles.topBar}>
            <BlurView intensity={60} tint={chrome.blurTint} style={[styles.topBarBlur, { paddingTop: insets.top + 8 }]}>
               <View style={styles.topBarRow}>
                  <TouchableOpacity style={styles.iconBtn} onPress={() => goBackOr(router, "/dispatches")}>
                     <Ionicons name="close" size={24} color={chrome.chromeFg} />
                  </TouchableOpacity>
                  <View style={styles.topBarCenter}>
                     <Text style={styles.topBarTitle}>Dispatch #{dispatchId}</Text>
                     <View style={[styles.modeBadge, { backgroundColor: Colors.cyanDim }]}>
                        <Ionicons name="cloud-upload" size={12} color={Colors.cyan} />
                        <Text style={[styles.modeBadgeText, { color: Colors.cyan }]}>CREATE DISPATCH</Text>
                     </View>
                  </View>
                  <TouchableOpacity
                     style={[styles.iconBtn, torch && styles.iconBtnActive]}
                     onPress={() => setTorch(!torch)}
                  >
                     <Ionicons
                        name={torch ? "flash" : "flash-outline"}
                        size={20}
                        color={torch ? Colors.bg : chrome.chromeFg}
                     />
                  </TouchableOpacity>
               </View>
            </BlurView>
         </View>

         <View style={styles.bottomArea}>
            <BlurView
               intensity={70}
               tint={chrome.blurTint}
               style={[styles.bottomBlur, { paddingBottom: insets.bottom + 12 }]}
            >
               <View style={styles.statsCard}>
                  <TouchableOpacity style={styles.statItem} activeOpacity={0.85} onPress={() => openSheet("valid")}>
                     {loadingParcels && parcelCount === 0 ? (
                        <ActivityIndicator size="small" color={chrome.chromeFg} />
                     ) : (
                        <Text style={styles.statVal}>{parcelCount}</Text>
                     )}
                     <Text style={styles.statLab}>Parcels</Text>
                  </TouchableOpacity>

                  <View style={styles.statDivider} />

                  <TouchableOpacity style={styles.statItem} activeOpacity={0.85} onPress={() => openSheet("valid")}>
                     <Text style={[styles.statVal, styles.statValWeight]} numberOfLines={1}>
                        {totalWeightLabel}
                     </Text>
                     <Text style={styles.statLab}>lbs</Text>
                  </TouchableOpacity>

                  <View style={styles.statDivider} />

                  <TouchableOpacity
                     style={styles.statItem}
                     activeOpacity={0.85}
                     onPress={() => openSheet("errors")}
                     disabled={errorCount === 0}
                  >
                     <Text style={[styles.statVal, { color: errorCount > 0 ? Colors.red : chrome.chromeMuted }]}>
                        {errorCount}
                     </Text>
                     <Text style={styles.statLab}>Errors</Text>
                  </TouchableOpacity>

                  {(parcelCount > 0 || errorCount > 0) && (
                     <TouchableOpacity style={styles.viewListBtn} onPress={() => openSheet("valid")}>
                        <Text style={styles.viewListText}>View</Text>
                        <Ionicons name="chevron-up" size={13} color={chrome.chromeFg} />
                     </TouchableOpacity>
                  )}
               </View>

               <TouchableOpacity
                  style={[styles.sendBtn, (parcelCount === 0 || finalizeMutation.isPending) && { opacity: 0.5 }]}
                  onPress={handleFinalize}
                  disabled={parcelCount === 0 || finalizeMutation.isPending}
               >
                  {finalizeMutation.isPending ? (
                     <ActivityIndicator color={Colors.primaryText} />
                  ) : (
                     <>
                        <Ionicons name="checkmark-circle" size={20} color={Colors.primaryText} />
                        <Text style={styles.sendBtnText}>
                           Finalize {parcelCount > 0 ? `${parcelCount} ` : ""}Parcels
                           {totalWeightLabel !== "—" ? ` · ${totalWeightLabel} lbs` : ""}
                        </Text>
                     </>
                  )}
               </TouchableOpacity>

               <Text style={styles.hintText}>Parcels are added instantly. Finalize when the dispatch is ready.</Text>
            </BlurView>
         </View>

         <Modal visible={showList} animationType="slide" transparent onRequestClose={() => setShowList(false)}>
            <View style={styles.sheetWrap}>
               <Pressable style={styles.sheetBackdrop} onPress={() => setShowList(false)} />
               <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
                  <View style={styles.sheetHandle} />
                  <View style={styles.sheetHeader}>
                     <Text style={styles.sheetTitle}>Dispatch #{dispatchId}</Text>
                     <View style={{ flex: 1 }} />
                     <TouchableOpacity style={styles.sheetCloseBtn} onPress={() => setShowList(false)}>
                        <Ionicons name="close" size={18} color={Colors.textPrimary} />
                     </TouchableOpacity>
                  </View>

                  <View style={styles.sheetTabs}>
                     <TouchableOpacity
                        style={[styles.sheetTab, listTab === "valid" && styles.sheetTabActive]}
                        onPress={() => setListTab("valid")}
                     >
                        <Text style={[styles.sheetTabText, listTab === "valid" && styles.sheetTabTextActive]}>
                           Parcels ({parcelCount})
                        </Text>
                     </TouchableOpacity>
                     <TouchableOpacity
                        style={[styles.sheetTab, listTab === "errors" && styles.sheetTabActive]}
                        onPress={() => setListTab("errors")}
                     >
                        <Text
                           style={[
                              styles.sheetTabText,
                              listTab === "errors" && styles.sheetTabTextActive,
                              errorCount > 0 && { color: Colors.red },
                           ]}
                        >
                           Errors ({errorCount})
                        </Text>
                     </TouchableOpacity>
                  </View>

                  {listTab === "errors" ? (
                     <FlatList
                        data={scanErrors}
                        keyExtractor={(item) => `${item.tracking_number}-${item.error_reason}-${item.scanned_at}`}
                        style={{ maxHeight: 400 }}
                        ListEmptyComponent={
                           <View style={styles.sheetEmpty}>
                              <Ionicons name="checkmark-circle-outline" size={32} color={Colors.green} />
                              <Text style={styles.sheetEmptyText}>No scan errors</Text>
                           </View>
                        }
                        renderItem={({ item }) => (
                           <LumaListRow
                              title={item.tracking_number}
                              subtitle={item.message || errorReasonLabel(item.error_reason)}
                              icon="alert-circle-outline"
                              avatarTone="soft"
                              avatarColor={Colors.red}
                              avatarBackground={Colors.redDim}
                              trailing={
                                 <TouchableOpacity
                                    onPress={() => removeError(item.tracking_number)}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                 >
                                    <Ionicons name="trash-outline" size={18} color={Colors.red} />
                                 </TouchableOpacity>
                              }
                           />
                        )}
                     />
                  ) : (
                     <FlatList
                        data={parcelsList}
                        keyExtractor={(item, index) =>
                           item.id?.toString() || `${item.hbl || item.tracking_number}-${index}`
                        }
                        style={{ maxHeight: 400 }}
                        ListEmptyComponent={
                           <View style={styles.sheetEmpty}>
                              <Ionicons name="cube-outline" size={32} color="rgba(255,255,255,0.3)" />
                              <Text style={styles.sheetEmptyText}>No parcels on this dispatch yet</Text>
                           </View>
                        }
                        ListHeaderComponent={
                           parcelCount > 0
                              ? () => (
                                   <Text style={styles.sheetSummary}>
                                      {parcelCount} parcels ·{" "}
                                      {totalWeightLabel === "—" ? "no weight" : `${totalWeightLabel} lbs`}
                                   </Text>
                                )
                              : undefined
                        }
                        renderItem={({ item }) => {
                           const weight = extractParcelWeight(item);
                           return (
                              <LumaListRow
                                 title={item.hbl || item.tracking_number || "Parcel"}
                                 subtitle={
                                    [
                                       extractParcelDescription(item),
                                       weight ? `${weight} lbs` : null,
                                       extractAgencyName(item),
                                    ]
                                       .filter(Boolean)
                                       .join(" · ") || "No description"
                                 }
                                 icon="cube-outline"
                                 avatarTone="soft"
                                 avatarColor={Colors.cyan}
                                 avatarBackground={Colors.cyanDim}
                                 trailing={
                                    <TouchableOpacity
                                       onPress={() => {
                                          Alert.alert(
                                             "Remove Parcel",
                                             `Remove ${item.hbl || item.tracking_number} from this dispatch?`,
                                             [
                                                { text: "Cancel", style: "cancel" },
                                                {
                                                   text: "Remove",
                                                   style: "destructive",
                                                   onPress: () =>
                                                      removeMutation.mutate(item.tracking_number || item.hbl),
                                                },
                                             ],
                                          );
                                       }}
                                       disabled={removeMutation.isPending}
                                       hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    >
                                       <Ionicons name="trash-outline" size={18} color={Colors.red} />
                                    </TouchableOpacity>
                                 }
                              />
                           );
                        }}
                     />
                  )}
               </View>
            </View>
         </Modal>
      </View>
   );
}

function makeStyles(Colors: AppColors, chrome: ReturnType<typeof useScannerChrome>) {
   return StyleSheet.create({
      container: { flex: 1, backgroundColor: chrome.containerBg },
      camera: { flex: 1 },
      flashOverlay: { ...StyleSheet.absoluteFill, backgroundColor: "#fff", zIndex: 30 },
      permWrap: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: Colors.bg, gap: 16 },
      permBtn: {
         backgroundColor: Colors.primary,
         paddingHorizontal: 30,
         paddingVertical: 15,
         borderRadius: Radius.control,
      },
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
      },
      statusBannerText: { color: "#fff", fontWeight: "800", fontSize: 14, textAlign: "center" },

      overlay: { ...StyleSheet.absoluteFill },
      overlayTop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
      overlayMiddle: { flexDirection: "row", height: SCAN_SIZE },
      overlaySide: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)" },
      overlayBottom: { flex: 1.5, backgroundColor: "rgba(0,0,0,0.5)" },
      scanWindow: { width: SCAN_SIZE, height: SCAN_SIZE, position: "relative", overflow: "hidden" },
      corner: { position: "absolute", width: 32, height: 32, zIndex: 2 },
      scanLine: { position: "absolute", left: 8, right: 8, height: 3, zIndex: 1 },
      scanLineInner: { flex: 1, height: 3, borderRadius: 2 },

      topBar: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
      topBarBlur: { overflow: "hidden" },
      topBarRow: {
         flexDirection: "row",
         justifyContent: "space-between",
         alignItems: "center",
         paddingHorizontal: 16,
         paddingVertical: 12,
      },
      topBarCenter: { alignItems: "center" },
      topBarTitle: { color: chrome.chromeFg, fontSize: 17, fontWeight: "800" },
      modeBadge: {
         flexDirection: "row",
         alignItems: "center",
         paddingHorizontal: 10,
         paddingVertical: 3,
         borderRadius: 10,
         marginTop: 4,
         gap: 4,
      },
      modeBadgeText: { fontSize: 10, fontWeight: "800", letterSpacing: 0.6 },
      iconBtn: {
         width: 44,
         height: 44,
         borderRadius: 999,
         backgroundColor: chrome.iconBtnBg,
         alignItems: "center",
         justifyContent: "center",
      },
      iconBtnActive: { backgroundColor: Colors.primary },

      bottomArea: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 20 },
      bottomBlur: { overflow: "hidden", padding: Spacing.md, gap: 10 },
      statsCard: {
         flexDirection: "row",
         alignItems: "center",
         backgroundColor: chrome.panelBg,
         borderWidth: StyleSheet.hairlineWidth,
         borderColor: chrome.panelBorder,
         borderRadius: Radius.xl,
         paddingVertical: 12,
         paddingHorizontal: Spacing.sm,
      },
      statItem: { flex: 1, alignItems: "center", minWidth: 0 },
      statVal: { fontSize: 20, fontWeight: "800", color: chrome.chromeFg },
      statValWeight: { fontSize: 18 },
      statLab: {
         fontSize: 9,
         color: chrome.chromeMuted,
         fontWeight: "700",
         textTransform: "uppercase",
         marginTop: 2,
      },
      statDivider: { width: StyleSheet.hairlineWidth, height: 30, backgroundColor: chrome.panelBorder },
      viewListBtn: {
         flexDirection: "row",
         alignItems: "center",
         gap: 3,
         backgroundColor: chrome.panelBg,
         paddingHorizontal: 10,
         paddingVertical: 7,
         borderRadius: Radius.full,
         marginLeft: 4,
      },
      viewListText: { fontSize: 12, fontWeight: "700", color: chrome.chromeFg },
      sendBtn: {
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         gap: 10,
         backgroundColor: Colors.primary,
         borderRadius: Radius.control,
         paddingVertical: 16,
      },
      sendBtnText: { color: Colors.primaryText, fontSize: 15, fontWeight: "700" },
      hintText: { fontSize: 11, color: chrome.chromeMuted, textAlign: "center", fontWeight: "500" },

      sheetWrap: { flex: 1, justifyContent: "flex-end" },
      sheetBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.45)" },
      sheet: {
         backgroundColor: Colors.card,
         borderTopLeftRadius: 28,
         borderTopRightRadius: 28,
         paddingHorizontal: Spacing.md,
         paddingTop: 10,
      },
      sheetHandle: {
         width: 36,
         height: 5,
         borderRadius: 3,
         backgroundColor: Colors.separator,
         alignSelf: "center",
         marginBottom: 14,
      },
      sheetHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
      sheetTitle: { fontSize: 20, fontWeight: "700", letterSpacing: -0.3, color: Colors.textPrimary },
      sheetSummary: {
         fontSize: 12,
         fontWeight: "600",
         color: Colors.textMuted,
         marginBottom: 8,
         paddingHorizontal: 4,
      },
      sheetTabs: {
         flexDirection: "row",
         backgroundColor: Colors.elevated,
         borderRadius: Radius.full,
         padding: 3,
         marginBottom: 10,
      },
      sheetTab: { flex: 1, paddingVertical: 8, borderRadius: Radius.full, alignItems: "center" },
      sheetTabActive: { backgroundColor: Colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.cardBorder, ...Shadows.card },
      sheetTabText: { fontSize: 13, fontWeight: "700", color: Colors.textMuted },
      sheetTabTextActive: { color: Colors.textPrimary },
      sheetEmpty: { alignItems: "center", paddingVertical: 32, gap: 10 },
      sheetEmptyText: { fontSize: 13, fontWeight: "600", color: Colors.textMuted },
      sheetCloseBtn: {
         width: 32,
         height: 32,
         borderRadius: 16,
         backgroundColor: Colors.elevated,
         alignItems: "center",
         justifyContent: "center",
      },
   });
}
