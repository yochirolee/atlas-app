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
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { Spacing, Radius, Shadows, AppColors } from "../../constants/theme";
import { useTheme } from "../../hooks/useTheme";
import { useScannerChrome } from "../../hooks/useScannerChrome";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import api from "../../services/api";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
   clearReceiveDraft,
   errorReasonLabel,
   extractAgencyName,
   extractParcelDescription,
   extractParcelWeight,
   formatTotalWeight,
   indexParcelsByTracking,
   loadReceiveDraft,
   saveReceiveDraft,
   type ReceiveDraftScan,
   type ReceiveErrorReason,
} from "../../lib/dispatch-receive-draft";
import { playScanError, playScanSuccess, preloadScanSounds } from "../../lib/scan-sounds";
import { looksLikeTrackingHbl, invalidScannedHblMessage } from "../../lib/validate-hbl";
import { LumaListRow, LumaStatusPill } from "../../components/luma-ui";

const { width } = Dimensions.get("window");
const SCAN_SIZE = width * 0.7;

interface ScannedParcel extends ReceiveDraftScan {}

type ListTab = "valid" | "pending" | "errors";

function hasParcelData(manifest: any | undefined): boolean {
   if (!manifest) return false;
   const hbl = String(manifest.tracking_number || manifest.hbl || "").trim();
   if (!hbl) return false;
   return true;
}

function fieldsFromManifest(manifest: any | undefined): {
   description?: string;
   weight?: string;
   agency_name?: string;
} {
   if (!manifest) return {};
   return {
      description: extractParcelDescription(manifest),
      weight: extractParcelWeight(manifest),
      agency_name: extractAgencyName(manifest),
   };
}

function classifyAgainstManifest(
   tn: string,
   dispatchId: number | null,
   expectedSet: Set<string>,
   alreadyReceivedSet: Set<string>,
   manifestByTracking: Map<string, any>,
): Pick<ScannedParcel, "kind" | "expected" | "error_reason" | "description" | "weight" | "agency_name"> {
   if (dispatchId == null) {
      return { kind: "valid", expected: null };
   }

   if (alreadyReceivedSet.has(tn)) {
      return { kind: "error", expected: false, error_reason: "already_received" };
   }

   const manifest = manifestByTracking.get(tn);
   const fields = fieldsFromManifest(manifest);
   const isExpected = expectedSet.has(tn);

   // On the pre-dispatch / manifest: corroborate. Off-manifest extras are still receivable
   // (the sending agency may have omitted them from the scan).
   if (isExpected && !hasParcelData(manifest)) {
      return { kind: "error", expected: true, error_reason: "no_parcel_data" };
   }

   return {
      kind: "valid",
      expected: isExpected,
      ...fields,
   };
}

export default function ReceiveScanner() {
   const { id } = useLocalSearchParams<{ id?: string }>();
   const dispatchId = id ? parseInt(id) : null;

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
   const [scans, setScans] = useState<ScannedParcel[]>([]);
   const [draftReady, setDraftReady] = useState(false);

   const [status, setStatus] = useState<{ msg: string; type: "success" | "error" | null }>({ msg: "", type: null });
   const statusAnim = useRef(new Animated.Value(-100)).current;
   const statusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

   const showStatus = useCallback((msg: string, type: "success" | "error") => {
      if (statusTimer.current) clearTimeout(statusTimer.current);
      setStatus({ msg, type });
      Animated.spring(statusAnim, { toValue: 0, useNativeDriver: true, tension: 50, friction: 7 }).start();
      statusTimer.current = setTimeout(() => {
         Animated.timing(statusAnim, { toValue: -100, duration: 300, useNativeDriver: true }).start(() => {
            setStatus({ msg: "", type: null });
         });
      }, 2200);
   }, [statusAnim]);

   const { data: dispatchParcels, isLoading: loadingExpected } = useQuery({
      queryKey: ["dispatch-parcels", dispatchId],
      queryFn: () => api.dispatch.getParcelsByDispatchId(dispatchId as number, 0, 6000),
      enabled: dispatchId != null,
   });

   const allRows: any[] =
      dispatchParcels?.rows ||
      dispatchParcels?.data?.rows ||
      dispatchParcels?.parcels ||
      (Array.isArray(dispatchParcels?.data) ? dispatchParcels.data : null) ||
      (Array.isArray(dispatchParcels) ? dispatchParcels : []) ||
      [];
   const manifestByTracking = indexParcelsByTracking(allRows);
   const expectedSet = new Set(
      allRows
         .filter((p) => p.status !== "RECEIVED_IN_DISPATCH")
         .map((p) => String(p.tracking_number || p.hbl || "").toUpperCase())
         .filter(Boolean),
   );
   const alreadyReceivedSet = new Set(
      allRows
         .filter((p) => p.status === "RECEIVED_IN_DISPATCH")
         .map((p) => String(p.tracking_number || p.hbl || "").toUpperCase())
         .filter(Boolean),
   );

   const validScans = scans.filter((s) => s.kind === "valid");
   const errorScans = scans.filter((s) => s.kind === "error");
   const validCount = validScans.length;
   const errorCount = errorScans.length;
   // Prefer scan.weight; fall back to live manifesto so stats stay correct even if enrich lags
   const validScansWithWeight = validScans.map((scan) => {
      if (scan.weight) return scan;
      const manifest = manifestByTracking.get(scan.tracking_number);
      const fromManifest = extractParcelWeight(manifest);
      return fromManifest ? { ...scan, weight: fromManifest } : scan;
   });
   const totalWeightLabel = formatTotalWeight(validScansWithWeight);

   const validTrackingSet = new Set(validScans.map((s) => s.tracking_number));
   const pendingParcels = allRows.filter((p) => {
      const tn = String(p.tracking_number || p.hbl || "").toUpperCase();
      return tn && p.status !== "RECEIVED_IN_DISPATCH" && !validTrackingSet.has(tn);
   });

   const receiveMutation = useMutation({
      mutationFn: (tracking_numbers: string[]) => api.dispatch.smartReceive(tracking_numbers),
      onSuccess: (result: any) => {
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(console.error);
         void clearReceiveDraft(dispatchId);
         setScans([]);
         queryClient.invalidateQueries({ queryKey: ["dispatches"] });
         if (dispatchId != null) {
            queryClient.invalidateQueries({ queryKey: ["dispatch-parcels", dispatchId] });
         }

         const summary = result?.summary || {};
         const totalReceived: number = summary.total_received ?? 0;
         const totalSkipped: number = summary.total_skipped ?? 0;
         const details: any[] = result?.details || [];

         const lines: string[] = [`${totalReceived} parcel(s) received`];

         const createdIds = (result?.created_dispatches || []).map((d: any) => `#${d.dispatch_id}`);
         if (createdIds.length > 0) lines.push(`New dispatches created: ${createdIds.join(", ")}`);

         const finalizedIds = (result?.finalized_dispatches || []).map((d: any) => `#${d.dispatch_id}`);
         if (finalizedIds.length > 0) lines.push(`Dispatches finalized: ${finalizedIds.join(", ")}`);

         const existingIds = (result?.received_in_existing || []).map((d: any) => `#${d.dispatch_id}`);
         if (existingIds.length > 0) lines.push(`Received in existing dispatches: ${existingIds.join(", ")}`);

         if (totalSkipped > 0) {
            const skippedDetails = details
               .filter((d) => d.status === "skipped")
               .map((d) => `${d.tracking_number}: ${d.reason || "Not found"}`)
               .join("\n");
            lines.push(`\n${totalSkipped} skipped:\n${skippedDetails}`);
         }

         Alert.alert("Reception Complete", lines.join("\n"), [
            { text: "OK", onPress: () => (router.canGoBack() ? router.back() : router.replace("/dispatches" as any)) },
         ]);
      },
      onError: (err: any) => {
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(console.error);
         Alert.alert(
            "Reception Failed",
            err?.response?.data?.message || "Could not send parcels to the server. Your scans are kept — try again.",
         );
      },
   });

   useEffect(() => {
      let cancelled = false;
      setDraftReady(false);
      setScans([]);

      loadReceiveDraft(dispatchId)
         .then((draftScans) => {
            if (cancelled) return;
            if (draftScans.length > 0) {
               setScans(draftScans);
               const validRestored = draftScans.filter((s) => s.kind === "valid").length;
               showStatus(`Restored ${validRestored} valid / ${draftScans.length} total scan(s)`, "success");
            }
         })
         .catch((err) => {
            console.warn("[receive] Failed to load draft:", err);
         })
         .finally(() => {
            if (!cancelled) setDraftReady(true);
         });

      return () => {
         cancelled = true;
      };
   }, [dispatchId]);

   useEffect(() => {
      if (!draftReady) return;
      saveReceiveDraft(dispatchId, scans).catch((err) => {
         console.warn("[receive] Failed to save draft:", err);
      });
   }, [scans, dispatchId, draftReady]);

   // Re-classify after manifest loads / draft restore
   useEffect(() => {
      if (dispatchId == null || !dispatchParcels) return;

      const rows: any[] =
         dispatchParcels?.rows ||
         dispatchParcels?.data?.rows ||
         dispatchParcels?.parcels ||
         (Array.isArray(dispatchParcels?.data) ? dispatchParcels.data : null) ||
         (Array.isArray(dispatchParcels) ? dispatchParcels : []) ||
         [];
      const byTracking = indexParcelsByTracking(rows);
      const expected = new Set(
         rows
            .filter((p) => p.status !== "RECEIVED_IN_DISPATCH")
            .map((p) => String(p.tracking_number || p.hbl || "").toUpperCase())
            .filter(Boolean),
      );
      const alreadyReceived = new Set(
         rows
            .filter((p) => p.status === "RECEIVED_IN_DISPATCH")
            .map((p) => String(p.tracking_number || p.hbl || "").toUpperCase())
            .filter(Boolean),
      );

      setScans((prev) => {
         if (prev.length === 0) return prev;
         let changed = false;
         const next = prev.map((scan) => {
            if (scan.error_reason === "invalid_format" || scan.error_reason === "duplicate") {
               return scan;
            }
            const classified = classifyAgainstManifest(
               scan.tracking_number,
               dispatchId,
               expected,
               alreadyReceived,
               byTracking,
            );
            const merged: ScannedParcel = {
               ...scan,
               kind: classified.kind,
               expected: classified.expected,
               error_reason: classified.kind === "valid" ? undefined : classified.error_reason ?? scan.error_reason,
               // Never wipe enriched fields with undefined from a thin manifesto row
               description: classified.description || scan.description,
               weight: classified.weight || scan.weight,
               agency_name: classified.agency_name || scan.agency_name,
            };
            if (
               scan.kind === merged.kind &&
               scan.expected === merged.expected &&
               scan.error_reason === merged.error_reason &&
               scan.description === merged.description &&
               scan.weight === merged.weight &&
               scan.agency_name === merged.agency_name
            ) {
               return scan;
            }
            changed = true;
            return merged;
         });
         return changed ? next : prev;
      });
   }, [dispatchParcels, dispatchId, draftReady]);

   const pulseAnim = useRef(new Animated.Value(1)).current;
   const scanY = useRef(new Animated.Value(0)).current;
   const flashAnim = useRef(new Animated.Value(0)).current;
   const scannedDebounce = useRef(false);
   const enrichAttempted = useRef(new Set<string>());

   const enrichScanFromNetwork = useCallback(async (tn: string): Promise<void> => {
      try {
         const [tracking, verified] = await Promise.all([
            api.tracking.lookup(tn).catch((err) => {
               console.warn("[receive] tracking lookup failed:", tn, err?.message || err);
               return null;
            }),
            api.dispatch.verifyParcel(tn).catch((err) => {
               console.warn("[receive] verifyParcel failed:", tn, err?.message || err);
               return null;
            }),
         ]);
         const sources = [
            tracking,
            tracking?.data,
            tracking?.parcel,
            verified,
            verified?.data,
            verified?.parcel,
            verified?.parcel_data,
         ].filter(Boolean);
         let weight: string | undefined;
         let description: string | undefined;
         let agency_name: string | undefined;
         for (const source of sources) {
            weight = weight ?? extractParcelWeight(source);
            description = description ?? extractParcelDescription(source);
            agency_name = agency_name ?? extractAgencyName(source);
         }

         if (__DEV__) {
            console.log("[receive] enrich", tn, { weight, description, agency_name, trackingKeys: tracking && Object.keys(tracking), verifiedKeys: verified && Object.keys(verified) });
         }

         if (!weight && !description && !agency_name) return;

         setScans((prev) =>
            prev.map((scan) => {
               if (scan.tracking_number !== tn) return scan;
               return {
                  ...scan,
                  weight: weight || scan.weight,
                  description: description || scan.description,
                  agency_name: agency_name || scan.agency_name,
               };
            }),
         );
      } catch (err) {
         console.warn("[receive] enrich failed:", err);
      }
   }, []);

   // Backfill weight/description for restored or partial valid scans (once each)
   useEffect(() => {
      if (!draftReady) return;
      for (const scan of scans) {
         if (scan.kind !== "valid") continue;
         if (scan.weight && scan.description) continue;
         if (enrichAttempted.current.has(scan.tracking_number)) continue;
         enrichAttempted.current.add(scan.tracking_number);
         void enrichScanFromNetwork(scan.tracking_number);
      }
   }, [draftReady, scans, enrichScanFromNetwork]);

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

   const flashSuccess = (): void => {
      Animated.sequence([
         Animated.timing(flashAnim, { toValue: 0.8, duration: 100, useNativeDriver: true }),
         Animated.timing(flashAnim, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start();
   };

   const appendErrorScan = (
      tn: string,
      error_reason: ReceiveErrorReason,
      extras?: Partial<ScannedParcel>,
   ): void => {
      setScans((prev) => {
         if (prev.some((s) => s.tracking_number === tn)) return prev;
         return [
            {
               tracking_number: tn,
               scanned_at: Date.now(),
               expected: false,
               kind: "error",
               error_reason,
               ...extras,
            },
            ...prev,
         ];
      });
   };

   const handleBarCodeScanned = ({ data }: { data: string }): void => {
      if (scannedDebounce.current) return;
      scannedDebounce.current = true;
      setTimeout(() => {
         scannedDebounce.current = false;
      }, 500);

      const raw = data.trim();
      if (!raw) return;
      const tn = raw.toUpperCase();

      if (!looksLikeTrackingHbl(tn)) {
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(console.error);
         void playScanError();
         showStatus(invalidScannedHblMessage(tn), "error");
         appendErrorScan(tn || raw, "invalid_format");
         return;
      }

      let shouldEnrich = false;

      setScans((prev) => {
         if (prev.some((s) => s.tracking_number === tn)) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(console.error);
            void playScanError();
            showStatus(`${tn} already scanned`, "error");
            return prev;
         }

         const classified = classifyAgainstManifest(
            tn,
            dispatchId,
            expectedSet,
            alreadyReceivedSet,
            manifestByTracking,
         );

         if (classified.kind === "error") {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(console.error);
            void playScanError();
            showStatus(`${tn} — ${errorReasonLabel(classified.error_reason)}`, "error");
         } else {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(console.error);
            void playScanSuccess();
            showStatus(
               classified.expected === false ? `Extra (not on manifest): ${tn}` : `Scanned: ${tn}`,
               "success",
            );
            flashSuccess();
            // Always enrich so weight fills even when manifesto omits it
            shouldEnrich = true;
         }

         return [
            {
               tracking_number: tn,
               scanned_at: Date.now(),
               ...classified,
            },
            ...prev,
         ];
      });

      if (shouldEnrich && !enrichAttempted.current.has(tn)) {
         enrichAttempted.current.add(tn);
         void enrichScanFromNetwork(tn);
      }
   };

   const removeScanItem = (tn: string): void => {
      setScans((prev) => prev.filter((s) => s.tracking_number !== tn));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(console.error);
   };

   const handleSend = (): void => {
      if (validCount === 0 || receiveMutation.isPending) return;
      const numbers = validScans.map((s) => s.tracking_number);
      const extraCount = validScans.filter((s) => s.expected === false).length;
      const weightPart = totalWeightLabel !== "—" ? ` (${totalWeightLabel} lbs)` : "";
      const extraPart =
         extraCount > 0
            ? `\n${extraCount} extra parcel(s) not on the original manifest will also be received.`
            : "";
      const errorPart =
         errorCount > 0 ? `\n${errorCount} unresolved scan(s) will not be sent.` : "";

      Alert.alert(
         "Confirm Reception",
         dispatchId != null
            ? `Receive ${numbers.length} parcels${weightPart} for Dispatch #${dispatchId}?${extraPart}${errorPart}`
            : `Receive ${numbers.length} scanned parcels${weightPart}?${extraPart}${errorPart}`,
         [
            { text: "Cancel", style: "cancel" },
            { text: "Receive", onPress: () => receiveMutation.mutate(numbers) },
         ],
      );
   };

   const openSheet = (tab: ListTab): void => {
      setListTab(tab);
      setShowList(true);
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
               </Animated.View>
               <View style={styles.overlaySide} />
            </View>
            <View style={styles.overlayBottom} />
         </View>

         <View style={styles.topBar}>
            <BlurView intensity={60} tint={chrome.blurTint} style={[styles.topBarBlur, { paddingTop: insets.top + 8 }]}>
               <View style={styles.topBarRow}>
                  <TouchableOpacity
                     style={styles.iconBtn}
                     onPress={() => (router.canGoBack() ? router.back() : router.replace("/dispatches" as any))}
                  >
                     <Ionicons name="close" size={24} color={chrome.chromeFg} />
                  </TouchableOpacity>
                  <View style={styles.topBarCenter}>
                     <Text style={styles.topBarTitle}>
                        {dispatchId != null ? `Dispatch #${dispatchId}` : "Receive Parcels"}
                     </Text>
                     <View style={[styles.modeBadge, { backgroundColor: Colors.greenDim }]}>
                        <Ionicons name="cloud-download" size={12} color={Colors.green} />
                        <Text style={[styles.modeBadgeText, { color: Colors.green }]}>
                           {dispatchId != null ? "RECEIVE DISPATCH" : "SMART RECEIVE"}
                        </Text>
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
            <BlurView intensity={70} tint={chrome.blurTint} style={[styles.bottomBlur, { paddingBottom: insets.bottom + 12 }]}>
               <View style={styles.statsCard}>
                  <TouchableOpacity style={styles.statItem} activeOpacity={0.85} onPress={() => openSheet("valid")}>
                     <Text style={styles.statVal}>{validCount}</Text>
                     <Text style={styles.statLab}>Parcels</Text>
                  </TouchableOpacity>

                  <View style={styles.statDivider} />

                  <TouchableOpacity style={styles.statItem} activeOpacity={0.85} onPress={() => openSheet("valid")}>
                     <Text style={[styles.statVal, styles.statValWeight]} numberOfLines={1}>
                        {totalWeightLabel}
                     </Text>
                     <Text style={styles.statLab}>lbs</Text>
                  </TouchableOpacity>

                  {dispatchId != null && (
                     <>
                        <View style={styles.statDivider} />
                        <TouchableOpacity
                           style={styles.statItem}
                           activeOpacity={0.85}
                           onPress={() => openSheet("pending")}
                           disabled={pendingParcels.length === 0 && !loadingExpected}
                        >
                           {loadingExpected ? (
                              <ActivityIndicator size="small" color={chrome.chromeFg} />
                           ) : (
                              <Text
                                 style={[
                                    styles.statVal,
                                    { color: pendingParcels.length > 0 ? Colors.amber : Colors.green },
                                 ]}
                              >
                                 {pendingParcels.length}
                              </Text>
                           )}
                           <Text style={styles.statLab}>Pending</Text>
                        </TouchableOpacity>
                     </>
                  )}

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

                  {(validCount > 0 || errorCount > 0 || pendingParcels.length > 0) && (
                     <TouchableOpacity style={styles.viewListBtn} onPress={() => openSheet("valid")}>
                        <Text style={styles.viewListText}>View</Text>
                        <Ionicons name="chevron-up" size={13} color={chrome.chromeFg} />
                     </TouchableOpacity>
                  )}
               </View>

               <TouchableOpacity
                  style={[styles.sendBtn, (validCount === 0 || receiveMutation.isPending) && { opacity: 0.5 }]}
                  onPress={handleSend}
                  disabled={validCount === 0 || receiveMutation.isPending}
               >
                  {receiveMutation.isPending ? (
                     <ActivityIndicator color={Colors.primaryText} />
                  ) : (
                     <>
                        <Ionicons name="cloud-upload" size={20} color={Colors.primaryText} />
                        <Text style={styles.sendBtnText}>
                           Receive {validCount > 0 ? `${validCount} ` : ""}Parcels
                           {totalWeightLabel !== "—" ? ` · ${totalWeightLabel} lbs` : ""}
                        </Text>
                     </>
                  )}
               </TouchableOpacity>

               <Text style={styles.hintText}>
                  Only valid parcels are sent. Errors stay on device until you dismiss them.
               </Text>
            </BlurView>
         </View>

         <Modal visible={showList} animationType="slide" transparent onRequestClose={() => setShowList(false)}>
            <View style={styles.sheetWrap}>
               <Pressable style={styles.sheetBackdrop} onPress={() => setShowList(false)} />
               <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
                  <View style={styles.sheetHandle} />
                  <View style={styles.sheetHeader}>
                     <Text style={styles.sheetTitle}>
                        {dispatchId != null ? `Dispatch #${dispatchId}` : "Scanned Parcels"}
                     </Text>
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
                           Valid ({validCount})
                        </Text>
                     </TouchableOpacity>
                     {dispatchId != null && (
                        <TouchableOpacity
                           style={[styles.sheetTab, listTab === "pending" && styles.sheetTabActive]}
                           onPress={() => setListTab("pending")}
                        >
                           <Text
                              style={[
                                 styles.sheetTabText,
                                 listTab === "pending" && styles.sheetTabTextActive,
                                 pendingParcels.length > 0 && { color: Colors.amber },
                              ]}
                           >
                              Pending ({pendingParcels.length})
                           </Text>
                        </TouchableOpacity>
                     )}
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

                  {listTab === "pending" && dispatchId != null ? (
                     <FlatList
                        data={pendingParcels}
                        keyExtractor={(item) => item.id?.toString() || item.tracking_number}
                        style={{ maxHeight: 400 }}
                        ListEmptyComponent={
                           <View style={styles.sheetEmpty}>
                              <Ionicons name="checkmark-done" size={32} color={Colors.green} />
                              <Text style={styles.sheetEmptyText}>All expected parcels scanned</Text>
                           </View>
                        }
                        renderItem={({ item }) => (
                           <LumaListRow
                              title={item.tracking_number || item.hbl}
                              subtitle={
                                 [
                                    extractParcelDescription(item),
                                    extractParcelWeight(item) ? `${extractParcelWeight(item)} lbs` : null,
                                    extractAgencyName(item),
                                 ]
                                    .filter(Boolean)
                                    .join(" · ") || "Pending scan"
                              }
                              icon="time-outline"
                              avatarTone="soft"
                              avatarColor={Colors.amber}
                              avatarBackground={Colors.amberDim}
                              trailingIcon={null}
                           />
                        )}
                     />
                  ) : listTab === "errors" ? (
                     <FlatList
                        data={errorScans}
                        keyExtractor={(item) => `${item.tracking_number}-${item.error_reason ?? "err"}`}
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
                              subtitle={errorReasonLabel(item.error_reason)}
                              icon="alert-circle-outline"
                              avatarTone="soft"
                              avatarColor={Colors.red}
                              avatarBackground={Colors.redDim}
                              trailing={
                                 <TouchableOpacity
                                    onPress={() => removeScanItem(item.tracking_number)}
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
                        data={validScans}
                        keyExtractor={(item) => item.tracking_number}
                        style={{ maxHeight: 400 }}
                        ListEmptyComponent={
                           <View style={styles.sheetEmpty}>
                              <Ionicons name="qr-code-outline" size={32} color="rgba(255,255,255,0.3)" />
                              <Text style={styles.sheetEmptyText}>No valid parcels scanned yet</Text>
                           </View>
                        }
                        ListHeaderComponent={
                           validCount > 0
                              ? () => (
                                   <Text style={styles.sheetSummary}>
                                      {validCount} parcels ·{" "}
                                      {totalWeightLabel === "—" ? "no weight" : `${totalWeightLabel} lbs`}
                                   </Text>
                                )
                              : undefined
                        }
                        renderItem={({ item }) => {
                           const manifest = manifestByTracking.get(item.tracking_number);
                           const weight = item.weight || extractParcelWeight(manifest);
                           const agency =
                              item.agency_name || extractAgencyName(manifest) || undefined;
                           const description = item.description || extractParcelDescription(manifest);
                           return (
                              <LumaListRow
                                 title={item.tracking_number}
                                 subtitle={
                                    [description, weight ? `${weight} lbs` : null]
                                       .filter(Boolean)
                                       .join(" · ") ||
                                    new Date(item.scanned_at).toLocaleTimeString([], {
                                       hour: "2-digit",
                                       minute: "2-digit",
                                    })
                                 }
                                 footer={
                                    agency ? (
                                       <Text style={{ fontSize: 12, fontWeight: "600", color: Colors.textSecondary }}>
                                          {agency}
                                       </Text>
                                    ) : null
                                 }
                                 icon={item.expected === false ? "add-circle-outline" : "qr-code-outline"}
                                 avatarTone="soft"
                                 avatarColor={item.expected === false ? Colors.primary : Colors.green}
                                 avatarBackground={item.expected === false ? Colors.primaryDim : Colors.greenDim}
                                 titleAccessory={
                                    item.expected === false ? (
                                       <LumaStatusPill label="Extra" color={Colors.primary} />
                                    ) : null
                                 }
                                 trailing={
                                    <TouchableOpacity
                                       onPress={() => removeScanItem(item.tracking_number)}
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
