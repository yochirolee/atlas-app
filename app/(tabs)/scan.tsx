import React, { useState, useRef, useEffect } from "react";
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
   TextInput,
   KeyboardAvoidingView,
   Platform,
   Modal,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Spacing, Radius, Shadows } from "../../constants/theme";
import { useTheme } from "../../hooks/useTheme";
import { useScannerChrome } from "../../hooks/useScannerChrome";
import { AppColors } from "../../constants/theme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TrackingResponse } from "../../data/types";
import { useScanLookup } from "../../hooks/useTracking";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { BlurView } from "expo-blur";
import { getEventLabel, getEventStatusKey, getLatestEvent, formatEventTimestamp } from "../../lib/tracking-events";
import { getStatusConfig } from "../../constants/status";
import { formatCityProvince, formatPersonName, resolvePlaceName } from "../../lib/person";

const { width } = Dimensions.get("window");
const SCAN_SIZE = width * 0.7;

function placeLabel(value: unknown): string {
   if (value == null) return "";
   if (typeof value === "string") return value;
   if (typeof value === "object" && value !== null && "name" in value) {
      const name = (value as { name?: unknown }).name;
      return typeof name === "string" ? name : "";
   }
   return "";
}

/* ───────────────────────── Result Card ───────────────────────── */
function ScanResult({ tracking, onScanAgain }: { tracking: TrackingResponse; onScanAgain: () => void }) {
   const router = useRouter();
   const { Colors } = useTheme();
   const styles = makeModalStyles(Colors);

   const parcel = tracking.parcels[0];
   const lastEvent = getLatestEvent(parcel.events || []);
   const statusKey = getEventStatusKey(lastEvent, (parcel as any).status || tracking.status);
   const config = getStatusConfig(statusKey);
   const statusLabel = (lastEvent ? getEventLabel(lastEvent) : null) || config.label;
   const trackingNumber = parcel.hbl || parcel.tracking_number || "";
   const agencyName =
      typeof tracking.agency === "object" ? (tracking.agency as any)?.name : tracking.agency || "--";
   const city = resolvePlaceName(tracking.city) || placeLabel(tracking.city);
   const province = resolvePlaceName(tracking.province) || placeLabel(tracking.province);
   const destination = [city, province].filter(Boolean).join(", ") || "--";
   const receiver = tracking.order?.receiver;
   const receiverName = formatPersonName(receiver);
   const receiverLocation = formatCityProvince(receiver);
   const weight = parcel.weight || tracking.weight;
   const updatedLabel = lastEvent ? formatEventTimestamp(lastEvent) : null;

   const detailRows = [
      { label: "Weight", value: weight ? `${weight} lbs` : "--", icon: "scale-outline" },
      { label: "Destination", value: destination, icon: "location-outline" },
   ].filter((row) => row.value && row.value !== "--");

   const scale = useRef(new Animated.Value(0.92)).current;
   const opacity = useRef(new Animated.Value(0)).current;

   useEffect(() => {
      Animated.parallel([
         Animated.spring(scale, { toValue: 1, useNativeDriver: true, tension: 65, friction: 8 }),
         Animated.timing(opacity, { toValue: 1, duration: 280, useNativeDriver: true }),
      ]).start();
   }, []);

   return (
      <Animated.View style={[styles.resultCard, { transform: [{ scale }], opacity }]}>
         <View style={styles.resultHeader}>
            {trackingNumber ? (
               <Text style={styles.resultHbl} numberOfLines={1}>
                  {trackingNumber}
               </Text>
            ) : null}
            {agencyName && agencyName !== "--" ? (
               <Text style={styles.resultAgency} numberOfLines={1}>
                  {agencyName}
               </Text>
            ) : null}
         </View>

         <View style={styles.resultHero}>
            <View style={[styles.resultHeroIcon, { backgroundColor: config.color + "18" }]}>
               <Ionicons name={config.icon as any} size={22} color={config.color} />
            </View>
            <View style={styles.resultHeroText}>
               <Text style={[styles.resultHeroStatus, { color: config.color }]}>{statusLabel}</Text>
               <Text style={styles.resultHeroDescription} numberOfLines={3}>
                  {parcel.description || "Sin descripción"}
               </Text>
               {updatedLabel ? <Text style={styles.resultHeroUpdated}>Updated {updatedLabel}</Text> : null}
            </View>
         </View>

         <View style={styles.resultDetails}>
            {receiverName ? (
               <>
                  <View style={styles.resultPersonRow}>
                     <View style={styles.resultPersonMain}>
                        <Text style={styles.resultPersonRole}>Receiver</Text>
                        <Text style={styles.resultPersonName} numberOfLines={2}>
                           {receiverName}
                        </Text>
                        {receiverLocation ? (
                           <Text style={styles.resultPersonMeta} numberOfLines={1}>
                              {receiverLocation}
                           </Text>
                        ) : null}
                     </View>
                  </View>
                  {detailRows.length > 0 ? <View style={styles.resultDivider} /> : null}
               </>
            ) : null}

            {detailRows.map((row, index) => (
               <View key={row.label}>
                  {index > 0 ? <View style={styles.resultDividerInset} /> : null}
                  <View style={styles.resultFactRow}>
                     <View style={styles.resultFactLeft}>
                        <Ionicons name={row.icon as any} size={14} color={Colors.textMuted} />
                        <Text style={styles.resultFactLabel}>{row.label}</Text>
                     </View>
                     <Text style={styles.resultFactValue} numberOfLines={2}>
                        {row.value}
                     </Text>
                  </View>
               </View>
            ))}
         </View>

         <View style={styles.resultActions}>
            <TouchableOpacity
               style={styles.resultViewBtn}
               activeOpacity={0.85}
               onPress={() =>
                  router.push({
                     pathname: "/history/[id]",
                     params: { id: trackingNumber, returnTo: "scan" },
                  })
               }
            >
               <Text style={styles.resultViewText}>View Details</Text>
               <Ionicons name="chevron-forward" size={18} color={Colors.primaryText} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.resultScanAgain} onPress={onScanAgain} activeOpacity={0.7}>
               <Ionicons name="scan-outline" size={18} color={Colors.textSecondary} />
               <Text style={styles.resultScanAgainText}>Scan another</Text>
            </TouchableOpacity>
         </View>
      </Animated.View>
   );
}

/* ───────────────────────── Main Screen ───────────────────────── */
export default function Scan() {
   const router = useRouter();
   const insets = useSafeAreaInsets();
   const [permission, requestPermission] = useCameraPermissions();
   const [scanned, setScanned] = useState(false);
   const [scannedId, setScannedId] = useState<string | null>(null);
   const [foundPackage, setFoundPackage] = useState<TrackingResponse | null>(null);
   const [torch, setTorch] = useState(false);
   const [showManual, setShowManual] = useState(false);
   const [manualInput, setManualInput] = useState("");

   const { data: trackingData, isLoading, error, isSuccess, isError } = useScanLookup(scannedId || "");

   const { Colors, Spacing, Radius, Shadows } = useTheme();
   const chrome = useScannerChrome();
   const styles = useStyles(Colors, chrome);

   const cooldownRef = useRef(false);

   const pulseAnim = useRef(new Animated.Value(1)).current;
   const scanY = useRef(new Animated.Value(0)).current;
   const flashAnim = useRef(new Animated.Value(0)).current;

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
   }, []);

   useEffect(() => {
      if (scannedId && isSuccess && trackingData) {
         if (trackingData.parcels?.length > 0) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(console.error);
            setFoundPackage(trackingData);
            setScanned(true);
            setShowManual(false);

            Animated.sequence([
               Animated.timing(flashAnim, { toValue: 1, duration: 100, useNativeDriver: true }),
               Animated.timing(flashAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
            ]).start();
         } else {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(console.error);
            alert("Package not found: " + scannedId);
            setScannedId(null);
            cooldownRef.current = false;
         }
      }
   }, [trackingData, isSuccess, scannedId]);

   useEffect(() => {
      if (scannedId && isError) {
         console.error(error);
         Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(console.error);
         alert("Error searching for package");
         setScannedId(null);
         cooldownRef.current = false;
      }
   }, [error, isError, scannedId]);

   const handleBarCodeScanned = async ({ data }: { data: string }) => {
      if (cooldownRef.current || scanned || isLoading || scannedId || showManual) return;

      const isUrl = /^(exp|http|https|ftp):\/\//i.test(data.trim());
      if (isUrl) return;

      cooldownRef.current = true;
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(console.error);
      setScannedId(data.trim());

      setTimeout(() => {
         if (!scanned && !foundPackage) {
            cooldownRef.current = false;
         }
      }, 5000);
   };

   const handleManualSubmit = async () => {
      const value = manualInput.trim();
      if (!value || isLoading) return;
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(console.error);
      setScannedId(value);
   };

   const reset = () => {
      setScanned(false);
      setScannedId(null);
      setFoundPackage(null);
      setManualInput("");
      cooldownRef.current = false;
   };

   if (!permission) return <View style={styles.container} />;

   if (!permission.granted) {
      return (
         <View style={[styles.permWrap, { paddingTop: insets.top }]}>
            <View style={styles.permContent}>
               <View style={styles.permIcon}>
                  <Ionicons name="camera" size={44} color={Colors.primary} />
               </View>
               <Text style={styles.permTitle}>Camera Access</Text>
               <Text style={styles.permSub}>
                  We need access to your camera to scan QR codes and barcodes on packages.
               </Text>
               <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
                  <Text style={styles.permBtnText}>Allow Camera</Text>
               </TouchableOpacity>
            </View>
         </View>
      );
   }

   return (
      <View style={styles.container}>
         <StatusBar barStyle={chrome.statusBarStyle} />

         <Animated.View pointerEvents="none" style={[styles.flashOverlay, { opacity: flashAnim }]} />

         <CameraView
            style={styles.camera}
            facing="back"
            enableTorch={torch}
            onBarcodeScanned={scanned || isLoading || showManual ? undefined : handleBarCodeScanned}
            barcodeScannerSettings={{ barcodeTypes: ["qr", "code128", "code39", "ean13", "pdf417"] }}
         />

         {!foundPackage && (
            <>
               <View style={styles.overlay}>
                  <View style={styles.overlayTop} />
                  <View style={styles.overlayMiddle}>
                     <View style={styles.overlaySide} />
                     <Animated.View style={[styles.scanWindow, { transform: [{ scale: pulseAnim }] }]}>
                        {[
                           { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 16 },
                           { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 16 },
                           { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 16 },
                           {
                              bottom: 0,
                              right: 0,
                              borderBottomWidth: 4,
                              borderRightWidth: 4,
                              borderBottomRightRadius: 16,
                           },
                        ].map((c, i) => (
                           <View key={i} style={[styles.corner, c as any, { borderColor: "#FFFFFF" }]} />
                        ))}
                        <Animated.View style={[styles.scanLine, { transform: [{ translateY: scanY }] }]}>
                           <View style={styles.scanLineInner} />
                        </Animated.View>

                        {isLoading && (
                           <View style={styles.loadingOverlay}>
                              <ActivityIndicator color="#FFFFFF" size="large" />
                              <Text style={styles.loadingText}>Searching…</Text>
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
                        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()}>
                           <Ionicons name="arrow-back" size={20} color={chrome.chromeFg} />
                        </TouchableOpacity>
                        <View style={styles.topBarCenter}>
                           <Ionicons name="scan" size={16} color={chrome.chromeFg} />
                           <Text style={styles.topBarTitle}>Package Scanner</Text>
                        </View>
                        <TouchableOpacity
                           style={[styles.iconBtn, torch && styles.iconBtnActive]}
                           onPress={() => setTorch((t) => !t)}
                        >
                           <Ionicons name={torch ? "flash" : "flash-outline"} size={20} color={torch ? Colors.bg : chrome.chromeFg} />
                        </TouchableOpacity>
                     </View>
                  </BlurView>
               </View>

               <View style={styles.bottomArea}>
                  <BlurView intensity={70} tint={chrome.blurTint} style={[styles.bottomBlur, { paddingBottom: insets.bottom + 16 }]}>
                     <Text style={styles.hint}>Align barcode or QR code within the frame</Text>

                     <View style={styles.dividerRow}>
                        <View style={styles.dividerLine} />
                        <Text style={styles.dividerText}>OR</Text>
                        <View style={styles.dividerLine} />
                     </View>

                     <TouchableOpacity
                        style={styles.manualBtn}
                        activeOpacity={0.8}
                        onPress={() => {
                           Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(console.error);
                           setShowManual(true);
                        }}
                     >
                        <Ionicons name="create-outline" size={20} color={chrome.chromeFg} />
                        <Text style={styles.manualBtnText}>Enter Tracking Manually</Text>
                        <Ionicons name="chevron-forward" size={16} color={chrome.chromeMuted} />
                     </TouchableOpacity>
                  </BlurView>
               </View>
            </>
         )}

         <Modal visible={showManual} transparent animationType="slide" onRequestClose={() => setShowManual(false)}>
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.modalWrap}>
               <TouchableOpacity style={styles.modalDismiss} activeOpacity={1} onPress={() => setShowManual(false)} />
               <View style={styles.modalSheet}>
                  <View style={styles.modalHandle} />

                  <View style={styles.modalHeader}>
                     <View style={styles.modalIconWrap}>
                        <Ionicons name="document-text-outline" size={24} color={Colors.primary} />
                     </View>
                     <Text style={styles.modalTitle}>Manual Entry</Text>
                     <Text style={styles.modalSub}>Type or paste the HBL tracking number</Text>
                  </View>

                  <View style={styles.inputRow}>
                     <Ionicons name="search-outline" size={20} color={Colors.textMuted} />
                     <TextInput
                        style={styles.input}
                        placeholder="e.g. CTE2602… or AEX2301…"
                        placeholderTextColor={Colors.textMuted}
                        value={manualInput}
                        onChangeText={setManualInput}
                        autoCapitalize="characters"
                        autoFocus
                        returnKeyType="search"
                        onSubmitEditing={handleManualSubmit}
                     />
                     {manualInput.length > 0 && (
                        <TouchableOpacity onPress={() => setManualInput("")}>
                           <Ionicons name="close-circle" size={20} color={Colors.textMuted} />
                        </TouchableOpacity>
                     )}
                  </View>

                  <TouchableOpacity
                     style={[styles.submitBtn, (!manualInput.trim() || isLoading) && styles.submitBtnDisabled]}
                     onPress={handleManualSubmit}
                     disabled={!manualInput.trim() || isLoading}
                     activeOpacity={0.8}
                  >
                     {isLoading ? (
                        <ActivityIndicator color={Colors.primaryText} />
                     ) : (
                        <>
                           <Ionicons name="search" size={20} color={Colors.primaryText} />
                           <Text style={styles.submitText}>Track Package</Text>
                        </>
                     )}
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowManual(false)}>
                     <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
               </View>
            </KeyboardAvoidingView>
         </Modal>

         {foundPackage && (
            <View style={styles.resultOverlay}>
               <BlurView intensity={50} tint={chrome.blurTint} style={StyleSheet.absoluteFill} />
               <View style={styles.resultContent}>
                  <ScanResult tracking={foundPackage} onScanAgain={reset} />
               </View>
            </View>
         )}
      </View>
   );
}

/* Viewfinder mask stays dark over the camera feed */
const cameraMaskStyles = StyleSheet.create({
   overlay: { ...StyleSheet.absoluteFill, flexDirection: "column" },
   overlayTop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
   overlayMiddle: { flexDirection: "row", height: SCAN_SIZE },
   overlaySide: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
   overlayBottom: { flex: 1.5, backgroundColor: "rgba(0,0,0,0.55)" },
   scanWindow: {
      width: SCAN_SIZE,
      height: SCAN_SIZE,
      position: "relative",
      overflow: "hidden",
      backgroundColor: "transparent",
   },
   corner: { position: "absolute", width: 32, height: 32, zIndex: 2 },
   scanLine: { position: "absolute", left: 8, right: 8, height: 3, zIndex: 1 },
   scanLineInner: { flex: 1, height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.6)" },
   loadingOverlay: {
      ...StyleSheet.absoluteFill,
      backgroundColor: "rgba(0,0,0,0.55)",
      alignItems: "center",
      justifyContent: "center",
      gap: 14,
      zIndex: 5,
   },
   loadingText: { color: "#FFFFFF", fontWeight: "700", fontSize: 15 },
   modalWrap: { flex: 1, justifyContent: "flex-end" },
   modalDismiss: { flex: 1 },
});

function makeChromeStyles(C: AppColors, chrome: ReturnType<typeof useScannerChrome>) {
   return StyleSheet.create({
      container: { flex: 1, backgroundColor: chrome.containerBg },
      camera: { flex: 1 },
      flashOverlay: {
         ...StyleSheet.absoluteFill,
         backgroundColor: "#fff",
         zIndex: 30,
      },
      topBar: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
      topBarBlur: { overflow: "hidden" },
      topBarRow: {
         flexDirection: "row",
         justifyContent: "space-between",
         alignItems: "center",
         paddingHorizontal: Spacing.md,
         paddingVertical: 14,
      },
      topBarCenter: { flexDirection: "row", alignItems: "center", gap: 8 },
      topBarTitle: { fontSize: 17, fontWeight: "700", color: chrome.chromeFg, letterSpacing: -0.3 },
      iconBtn: {
         width: 44,
         height: 44,
         borderRadius: 999,
         backgroundColor: chrome.iconBtnBg,
         alignItems: "center",
         justifyContent: "center",
      },
      iconBtnActive: { backgroundColor: C.primary },
      bottomArea: { position: "absolute", bottom: 0, left: 0, right: 0, zIndex: 10 },
      bottomBlur: {
         overflow: "hidden",
         paddingHorizontal: Spacing.lg,
         paddingTop: 14,
         alignItems: "center",
         gap: 14,
      },
      hint: { fontSize: 14, color: chrome.chromeMuted, fontWeight: "500", textAlign: "center" },
      dividerRow: { flexDirection: "row", alignItems: "center", gap: 12, width: "60%" },
      dividerLine: { flex: 1, height: 1, backgroundColor: chrome.panelBorder },
      dividerText: { fontSize: 12, color: chrome.chromeMuted, fontWeight: "700" },
      manualBtn: {
         width: "100%",
         borderRadius: 999,
         overflow: "hidden",
         backgroundColor: chrome.panelBg,
         borderWidth: 1,
         borderColor: chrome.panelBorder,
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         gap: 10,
         paddingVertical: 16,
         paddingHorizontal: 20,
      },
      manualBtnText: { flex: 1, color: chrome.chromeFg, fontSize: 15, fontWeight: "600" },
   });
}

/* ─── Theme-dependent styles ─────────────────────────────────────────── */
function makeModalStyles(C: any) {
   return StyleSheet.create({
      modalSheet: {
         borderTopLeftRadius: 16,
         borderTopRightRadius: 16,
         padding: Spacing.xl,
         backgroundColor: C.bg,
      },
      modalHandle: {
         width: 40,
         height: 5,
         borderRadius: 3,
         alignSelf: "center",
         marginBottom: 24,
         backgroundColor: C.cardBorder,
      },
      modalHeader: { alignItems: "center", marginBottom: 28 },
      modalIconWrap: {
         width: 56,
         height: 56,
         borderRadius: 999,
         alignItems: "center",
         justifyContent: "center",
         marginBottom: 14,
         backgroundColor: C.cyanDim,
      },
      modalTitle: { fontSize: 24, fontWeight: "700", letterSpacing: -0.5, color: C.textPrimary },
      modalSub: { fontSize: 14, marginTop: 6, color: C.textSecondary },
      inputRow: {
         flexDirection: "row",
         alignItems: "center",
         borderRadius: Radius.control,
         paddingHorizontal: 16,
         height: 56,
         borderWidth: 1,
         borderColor: C.cardBorder,
         backgroundColor: C.elevated,
         gap: 12,
         marginBottom: 20,
      },
      input: { flex: 1, fontSize: 16, fontWeight: "600", letterSpacing: 0.5, color: C.textPrimary },
      submitBtn: {
         borderRadius: Radius.control,
         overflow: "hidden",
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         backgroundColor: C.primary,
         paddingVertical: 16,
         gap: 8,
      },
      submitBtnDisabled: { opacity: 0.3 },
      submitText: { fontSize: 16, fontWeight: "700", color: C.primaryText },
      cancelBtn: { alignItems: "center", paddingVertical: 16 },
      cancelText: { fontSize: 14, fontWeight: "600", color: C.textSecondary },
      resultOverlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", zIndex: 20 },
      resultContent: { width: "100%", paddingHorizontal: Spacing.md },
      resultCard: {
         borderRadius: Radius.lg,
         padding: Spacing.md,
         gap: Spacing.sm,
         backgroundColor: C.bg,
         borderWidth: StyleSheet.hairlineWidth,
         borderColor: C.cardBorder,
         ...Shadows.elevated,
      },
      resultHeader: {
         gap: 4,
         marginBottom: 4,
         alignItems: "center",
      },
      resultHbl: {
         fontSize: 18,
         fontWeight: "700",
         color: C.textPrimary,
         letterSpacing: -0.2,
         textAlign: "center",
      },
      resultAgency: {
         fontSize: 15,
         fontWeight: "600",
         color: C.textSecondary,
         letterSpacing: -0.1,
         textAlign: "center",
      },
      resultHero: {
         flexDirection: "row",
         alignItems: "flex-start",
         gap: 14,
         backgroundColor: C.card,
         borderRadius: Radius.lg,
         borderWidth: StyleSheet.hairlineWidth,
         borderColor: C.cardBorder,
         padding: Spacing.md,
      },
      resultHeroIcon: {
         width: 44,
         height: 44,
         borderRadius: 22,
         alignItems: "center",
         justifyContent: "center",
      },
      resultHeroText: {
         flex: 1,
         minWidth: 0,
         gap: 4,
      },
      resultHeroStatus: {
         fontSize: 15,
         fontWeight: "700",
         letterSpacing: -0.2,
      },
      resultHeroDescription: {
         fontSize: 16,
         fontWeight: "400",
         color: C.textPrimary,
         lineHeight: 22,
         letterSpacing: -0.2,
      },
      resultHeroUpdated: {
         fontSize: 12,
         fontWeight: "500",
         color: C.textMuted,
         marginTop: 2,
      },
      resultDetails: {
         backgroundColor: C.card,
         borderRadius: Radius.lg,
         borderWidth: StyleSheet.hairlineWidth,
         borderColor: C.cardBorder,
         overflow: "hidden",
      },
      resultDivider: {
         height: StyleSheet.hairlineWidth,
         backgroundColor: C.cardBorder,
      },
      resultDividerInset: {
         height: StyleSheet.hairlineWidth,
         backgroundColor: C.cardBorder,
         marginLeft: Spacing.md,
      },
      resultPersonRow: {
         flexDirection: "row",
         alignItems: "flex-start",
         gap: 12,
         paddingHorizontal: Spacing.md,
         paddingVertical: 14,
      },
      resultPersonMain: {
         flex: 1,
         minWidth: 0,
         gap: 2,
      },
      resultPersonRole: {
         fontSize: 12,
         fontWeight: "600",
         color: C.textMuted,
         letterSpacing: -0.08,
         marginBottom: 2,
      },
      resultPersonName: {
         fontSize: 17,
         fontWeight: "600",
         color: C.textPrimary,
         letterSpacing: -0.2,
      },
      resultPersonMeta: {
         fontSize: 13,
         fontWeight: "400",
         color: C.textSecondary,
         marginTop: 2,
      },
      resultFactRow: {
         flexDirection: "row",
         alignItems: "flex-start",
         justifyContent: "space-between",
         gap: Spacing.md,
         paddingHorizontal: Spacing.md,
         paddingVertical: 12,
      },
      resultFactLeft: {
         flexDirection: "row",
         alignItems: "center",
         gap: 6,
         width: 120,
      },
      resultFactLabel: {
         fontSize: 13,
         color: C.textMuted,
         fontWeight: "500",
      },
      resultFactValue: {
         flex: 1,
         fontSize: 15,
         color: C.textPrimary,
         fontWeight: "500",
         textAlign: "right",
         letterSpacing: -0.1,
      },
      resultActions: { gap: 4, width: "100%", marginTop: Spacing.xs },
      resultScanAgain: {
         width: "100%",
         borderRadius: Radius.control,
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         gap: 8,
         paddingVertical: 14,
         backgroundColor: "transparent",
      },
      resultScanAgainText: { fontSize: 14, fontWeight: "600", color: C.textSecondary },
      resultViewBtn: {
         width: "100%",
         borderRadius: Radius.control,
         overflow: "hidden",
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         gap: 6,
         paddingVertical: 16,
         paddingHorizontal: Spacing.md,
         backgroundColor: C.primary,
      },
      resultViewText: { fontSize: 16, fontWeight: "700", color: C.primaryText },
      permWrap: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: C.bg },
      permContent: { alignItems: "center", paddingHorizontal: 40, gap: 12 },
      permIcon: {
         width: 100,
         height: 100,
         borderRadius: 999,
         alignItems: "center",
         justifyContent: "center",
         marginBottom: 8,
         backgroundColor: C.elevated,
      },
      permTitle: { fontSize: 24, fontWeight: "700", color: C.textPrimary },
      permSub: { fontSize: 15, textAlign: "center", lineHeight: 24, color: C.textSecondary },
      permBtn: {
         paddingHorizontal: 40,
         paddingVertical: 16,
         borderRadius: Radius.control,
         marginTop: 8,
         backgroundColor: C.primary,
      },
      permBtnText: { fontSize: 16, fontWeight: "700", color: C.primaryText },
   });
}

/* Merge helper so JSX can use one `styles` object */
function useStyles(C: AppColors, chrome: ReturnType<typeof useScannerChrome>) {
   return { ...cameraMaskStyles, ...makeChromeStyles(C, chrome), ...makeModalStyles(C) };
}
