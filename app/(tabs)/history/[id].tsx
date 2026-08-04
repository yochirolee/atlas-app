import React, { useState, useEffect, useCallback } from "react";
import {
   View,
   Text,
   ScrollView,
   StyleSheet,
   TouchableOpacity,
   StatusBar,
   Dimensions,
   ActivityIndicator,
   Image,
   Modal,
   FlatList,
   Pressable,
   BackHandler,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Spacing, Radius, Shadows, AppColors } from "../../../constants/theme";
import { useTheme } from "../../../hooks/useTheme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { useScanLookup, useOrderDetails } from "../../../hooks/useTracking";
import { useLocalDeliveryDetail } from "../../../hooks/useLocalDelivery";
import { getPhotosByHbl, getLocationByHbl } from "../../../services/delivery-db";
import { WebView } from "react-native-webview";
import { LinearGradient } from "expo-linear-gradient";
import { getStatusConfig } from "../../../constants/status";
import { getEventStatusKey, getEventSubtitle, getLatestEvent, getDeliveryCoordinates, sortEventsNewestFirst, formatEventTimestamp, getEventBadgeLabel, getEventLabel, getEventPhotoUrls } from "../../../lib/tracking-events";
import {
   dialPhoneNumber,
   formatCityProvince,
   formatPersonName,
   formatPersonPhone,
   getPersonAddress,
   getPersonCi,
   mergeParty,
   openWhatsApp,
   resolvePlaceName,
   type PersonLike,
} from "../../../lib/person";
import { goBackOr, resolveReturnToParam } from "../../../lib/navigation-back";
import { normalizeTrackingHbl } from "../../../lib/normalize-hbl";
import { resolveParcelPhotos } from "../../../lib/resolve-parcel-photos";

const { width } = Dimensions.get("window");

type TabKey = "timeline" | "details";

type DetailField = { label: string; value: string; icon: string };

type ProofLocation = { latitude: number; longitude: number };

function buildMapHtml(loc: ProofLocation, markerColor: string, interactive: boolean): string {
   const zoom = interactive ? 16 : 15;
   return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="initial-scale=1,maximum-scale=1,user-scalable=no" />
  <script src="https://unpkg.com/maplibre-gl@3.6.2/dist/maplibre-gl.js"></script>
  <link href="https://unpkg.com/maplibre-gl@3.6.2/dist/maplibre-gl.css" rel="stylesheet" />
  <style>
    body { margin: 0; padding: 0; background: #e5e5e5; }
    #map { position: absolute; top: 0; bottom: 0; width: 100%; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = new maplibregl.Map({
      container: 'map',
      style: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
      center: [${loc.longitude}, ${loc.latitude}],
      zoom: ${zoom},
      interactive: ${interactive},
      attributionControl: false
    });
    map.on('load', () => {
      map.resize();
      new maplibregl.Marker({ color: '${markerColor}' })
        .setLngLat([${loc.longitude}, ${loc.latitude}])
        .addTo(map);
    });
    ${interactive ? "map.addControl(new maplibregl.NavigationControl());" : ""}
  </script>
</body>
</html>`;
}

function DeliveryMapSection({
   proofLocation,
   Colors,
   styles,
   onExpand,
}: {
   proofLocation: ProofLocation;
   Colors: AppColors;
   styles: ReturnType<typeof makeStyles>;
   onExpand: () => void;
}): React.JSX.Element {
   return (
      <View style={styles.mapSection}>
         <View style={styles.sectionHeader}>
            <Ionicons name="location" size={18} color={Colors.cyan} />
            <Text style={styles.sectionTitle}>Delivery Location</Text>
         </View>
         <TouchableOpacity activeOpacity={0.9} style={styles.mapContainer} onPress={onExpand}>
            <WebView
               originWhitelist={["*"]}
               scrollEnabled={false}
               javaScriptEnabled
               domStorageEnabled
               mixedContentMode="always"
               style={{ flex: 1, backgroundColor: "#e5e5e5" }}
               source={{ html: buildMapHtml(proofLocation, Colors.cyan, false) }}
            />
            <LinearGradient colors={["rgba(0,0,0,0.6)", "transparent"]} style={styles.mapOverlay} />
            <TouchableOpacity style={styles.expandMapBtn} onPress={onExpand}>
               <Ionicons name="expand-outline" size={16} color="#fff" />
            </TouchableOpacity>
         </TouchableOpacity>
         <Text style={styles.mapHint}>Precise location where the package was delivered.</Text>
      </View>
   );
}

function PackageSummaryCard({
   fields,
   styles,
   Colors,
}: {
   fields: DetailField[];
   styles: ReturnType<typeof makeStyles>;
   Colors: AppColors;
}) {
   return (
      <View style={styles.packageCard}>
         {fields.map((row, index) => (
            <View key={row.label}>
               <View style={styles.packageRow}>
                  <View style={styles.packageRowLeft}>
                     <Ionicons name={row.icon as any} size={14} color={Colors.textMuted} />
                     <Text style={styles.packageRowLabel}>{row.label}</Text>
                  </View>
                  <Text style={styles.packageRowValue} numberOfLines={3}>
                     {row.value}
                  </Text>
               </View>
               {index < fields.length - 1 ? <View style={styles.packageDivider} /> : null}
            </View>
         ))}
      </View>
   );
}

function ContactInfoRow({
   icon,
   label,
   value,
   styles,
   Colors,
}: {
   icon: string;
   label: string;
   value: string;
   styles: ReturnType<typeof makeStyles>;
   Colors: AppColors;
}) {
   return (
      <View style={styles.contactInfoRow}>
         <Ionicons name={icon as any} size={16} color={Colors.textMuted} />
         <Text style={styles.contactInfoLabel}>{label}</Text>
         <Text style={styles.contactInfoValue} numberOfLines={4} selectable>
            {value}
         </Text>
      </View>
   );
}

function ContactPersonCard({
   roleLabel,
   roleIcon,
   person,
   showAddress = false,
   showWhatsApp = true,
   styles,
   Colors,
}: {
   roleLabel: string;
   roleIcon: string;
   person: PersonLike | undefined;
   showAddress?: boolean;
   showWhatsApp?: boolean;
   styles: ReturnType<typeof makeStyles>;
   Colors: AppColors;
}) {
   const name = formatPersonName(person);
   const ci = getPersonCi(person);
   const phone = formatPersonPhone(person);
   const location = formatCityProvince(person);
   const address = getPersonAddress(person);

   if (!name && !ci && !phone && !(showAddress && (location || address))) return null;

   return (
      <View style={styles.contactSection}>
         <View style={styles.sectionHeader}>
            <Ionicons name={roleIcon as any} size={18} color={Colors.textSecondary} />
            <Text style={styles.sectionTitle}>{roleLabel}</Text>
         </View>

         <View style={styles.contactCard}>
            {name ? <Text style={styles.contactName}>{name}</Text> : null}
            {(ci || phone || (showAddress && (location || address))) && name ? (
               <View style={styles.packageDivider} />
            ) : null}

            {ci ? <ContactInfoRow icon="card-outline" label="CI" value={ci} styles={styles} Colors={Colors} /> : null}

            {phone ? (
               <View style={styles.contactPhoneBlock}>
                  <ContactInfoRow icon="call-outline" label="Phone" value={phone} styles={styles} Colors={Colors} />
                  {showWhatsApp ? (
                     <View style={styles.contactActions}>
                        <TouchableOpacity
                           style={styles.callBtn}
                           onPress={() => dialPhoneNumber(phone)}
                           activeOpacity={0.85}
                        >
                           <Ionicons name="call-outline" size={16} color={Colors.textPrimary} />
                           <Text style={styles.contactBtnText}>Call</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                           style={styles.whatsappBtn}
                           onPress={() => openWhatsApp(phone)}
                           activeOpacity={0.85}
                        >
                           <Ionicons name="logo-whatsapp" size={17} color="#FFFFFF" />
                           <Text style={styles.contactBtnTextLight}>WhatsApp</Text>
                        </TouchableOpacity>
                     </View>
                  ) : (
                     <TouchableOpacity
                        style={styles.callBtnSingle}
                        onPress={() => dialPhoneNumber(phone)}
                        activeOpacity={0.85}
                     >
                        <Ionicons name="call-outline" size={16} color={Colors.textPrimary} />
                        <Text style={styles.contactBtnText}>Call</Text>
                     </TouchableOpacity>
                  )}
               </View>
            ) : null}

            {showAddress && location ? (
               <ContactInfoRow
                  icon="location-outline"
                  label="City / Province"
                  value={location}
                  styles={styles}
                  Colors={Colors}
               />
            ) : null}

            {showAddress && address ? (
               <ContactInfoRow icon="home-outline" label="Address" value={address} styles={styles} Colors={Colors} />
            ) : null}
         </View>
      </View>
   );
}

export default function PackageDetail() {
   const { id, returnTo } = useLocalSearchParams<{ id: string; returnTo?: string | string[] }>();
   const returnToParam = resolveReturnToParam(returnTo);
   const hbl = normalizeTrackingHbl(id);
   const router = useRouter();
   const insets = useSafeAreaInsets();
   const { Colors } = useTheme();
   const styles = makeStyles(Colors);
   const [tab, setTab] = useState<TabKey>("timeline");
   const [selectedHbl, setSelectedHbl] = useState<string | null>(hbl || null);
   const [localPhotos, setLocalPhotos] = useState<string[]>([]);
   const [deliveryLocation, setDeliveryLocation] = useState<{ latitude: number; longitude: number } | null>(null);
   const [isMapModalVisible, setIsMapModalVisible] = useState(false);
   const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null);
   const [galleryPhotos, setGalleryPhotos] = useState<string[]>([]);

   const handleBack = useCallback((): void => {
      if (returnToParam === "scan") {
         router.replace("/scan");
         return;
      }
      // From History tab stack → parcel list. router.back() pops [id] → index.
      goBackOr(router, "/history");
   }, [returnToParam, router]);

   useFocusEffect(
      useCallback(() => {
         const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
            handleBack();
            return true;
         });
         return () => subscription.remove();
      }, [handleBack])
   );

   const openPhotoGallery = (photos: string[], index = 0): void => {
      if (photos.length === 0) return;
      setGalleryPhotos(photos);
      setSelectedPhotoIndex(index);
   };

   const closePhotoGallery = (): void => {
      setSelectedPhotoIndex(null);
      setGalleryPhotos([]);
   };

   const localQuery = useLocalDeliveryDetail(hbl);
   const needsApiLookup = localQuery.isFetched && !localQuery.data;
   const apiQuery = useScanLookup(needsApiLookup ? hbl : null);

   const trackingData = localQuery.data ?? apiQuery.data;
   const orderIdForFetch = trackingData?.orderId ?? trackingData?.order_id;
   const { data: orderDetails } = useOrderDetails(orderIdForFetch);

   // Sync selectedHbl when navigate from one history item to another or when data loads
   useEffect(() => {
      if (hbl) {
         setSelectedHbl(hbl);
      } else if (trackingData && trackingData.parcels?.length > 0 && !selectedHbl) {
         setSelectedHbl(trackingData.parcels[0].hbl);
      }
   }, [trackingData, hbl, selectedHbl]);

   useFocusEffect(
      useCallback(() => {
         if (needsApiLookup && hbl) {
            void apiQuery.refetch();
         }
         if (selectedHbl) {
            getPhotosByHbl(selectedHbl).then(setLocalPhotos);
            getLocationByHbl(selectedHbl).then((loc) => {
               if (loc) {
                  setDeliveryLocation(loc);
               }
            });
         }
      }, [needsApiLookup, hbl, selectedHbl, apiQuery.refetch]),
   );

   // Fetch local data (photos and location) when HBL or tracking data changes
   useEffect(() => {
      if (selectedHbl) {
         setLocalPhotos([]);
         setDeliveryLocation(null);
         getPhotosByHbl(selectedHbl).then(setLocalPhotos);

         getLocationByHbl(selectedHbl).then((loc) => {
            if (loc) {
               setDeliveryLocation(loc);
            } else if (trackingData?.parcels) {
               const currentParcel =
                  trackingData.parcels.find((p: any) => p.hbl === selectedHbl || p.tracking_number === selectedHbl) ||
                  trackingData.parcels[0];
               const coords = getDeliveryCoordinates(currentParcel);
               if (coords) setDeliveryLocation(coords);
            }
         });
      }
   }, [selectedHbl, trackingData]);

   const waitingForData =
      !!hbl &&
      !trackingData &&
      (localQuery.isLoading || (needsApiLookup && apiQuery.isLoading) || !localQuery.isFetched);

   if (!hbl || waitingForData) {
      return (
         <View style={[styles.container, { paddingTop: insets.top, alignItems: "center", justifyContent: "center" }]}>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={{ color: Colors.textSecondary, marginTop: 12 }}>Loading tracking details...</Text>
         </View>
      );
   }

   if (!trackingData?.parcels?.length) {
      return (
         <View style={[styles.container, { paddingTop: insets.top, alignItems: "center", justifyContent: "center" }]}>
            <Ionicons name="alert-circle-outline" size={48} color={Colors.red} />
            <Text style={{ color: Colors.textPrimary, marginTop: 12 }}>Package not found</Text>
            {apiQuery.error && !localQuery.data ? (
               <Text style={{ color: Colors.textSecondary, marginTop: 8, textAlign: "center", paddingHorizontal: 24 }}>
                  {apiQuery.error instanceof Error ? apiQuery.error.message : "Unknown error"}
               </Text>
            ) : null}
            <TouchableOpacity style={styles.backBtnSmall} onPress={handleBack}>
               <Text style={{ color: Colors.primary }}>Go Back</Text>
            </TouchableOpacity>
         </View>
      );
   }

   const data = trackingData;

   // Find the selected parcel
   const parcel =
      data.parcels.find((p: any) => p.hbl === selectedHbl || p.tracking_number === selectedHbl) || data.parcels[0];
   const orderId = data.orderId ?? data.order_id;
   const parcelWeight = parcel.weight || data.weight;
   const trackingNumber = parcel.hbl || parcel.tracking_number || selectedHbl;

   // Local DB + API event photos (cross-device); deduped by Cloudinary key
   const allPhotos = resolveParcelPhotos(localPhotos, parcel);
   const proofLocation = deliveryLocation ?? getDeliveryCoordinates(parcel);

   // Map real status to a visual config
   const timelineEvents = sortEventsNewestFirst(parcel.events || []);
   const lastEvent = getLatestEvent(parcel.events || []);
   const statusKey = getEventStatusKey(lastEvent, parcel.status || data.status);

   const config = getStatusConfig(statusKey);
   const statusLabel = getEventLabel(lastEvent || {}) || config.label;

   const orderReceiver = orderDetails?.receiver ?? orderDetails?.order?.receiver;
   const orderCustomer = orderDetails?.customer ?? orderDetails?.order?.customer;
   const customer = mergeParty(data.order?.customer, orderCustomer);
   const receiver = mergeParty(data.order?.receiver, orderReceiver);
   const destinationCity = resolvePlaceName(data.city ?? receiver?.city);
   const destinationProvince = resolvePlaceName(data.province ?? receiver?.province);
   const destination =
      destinationCity && destinationProvince
         ? `${destinationCity}, ${destinationProvince}`
         : destinationCity || destinationProvince || "--";

   const agencyName = typeof data.agency === "object" ? (data.agency as any)?.name : data.agency || "--";

   const parcelFields: DetailField[] = [
      { label: "Tracking HBL", value: trackingNumber ?? "--", icon: "qr-code-outline" },
      { label: "Description", value: parcel.description || "--", icon: "document-text-outline" },
      { label: "Weight", value: parcelWeight ? `${parcelWeight} lbs` : "--", icon: "scale-outline" },
      { label: "Order ID", value: orderId ? `#${orderId}` : "--", icon: "receipt-outline" },
      {
         label: "Origin",
         value: agencyName,
         icon: "business-outline",
      },
      { label: "Destination", value: destination, icon: "location-outline" },
   ];

   const hasCustomerCard = !!(formatPersonName(customer) || getPersonCi(customer) || formatPersonPhone(customer));
   const hasReceiverCard = !!(
      formatPersonName(receiver) ||
      getPersonCi(receiver) ||
      formatPersonPhone(receiver) ||
      formatCityProvince(receiver) ||
      getPersonAddress(receiver)
   );

   const TABS: { key: TabKey; label: string; icon: string }[] = [
      { key: "timeline", label: "Timeline", icon: "git-branch-outline" },
      { key: "details", label: "Details", icon: "cube-outline" },
   ];

   return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
         <StatusBar barStyle="dark-content" />

         {/* Header */}
         <View style={styles.header}>
            <TouchableOpacity style={styles.backBtn} onPress={handleBack}>
               <Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
               <Text style={styles.headerTitle} numberOfLines={1}>
                  {trackingNumber || "Parcel Details"}
               </Text>
               <View style={styles.headerStatusRow}>
                  <Ionicons name={config.icon as any} size={12} color={config.color} />
                  <Text style={[styles.headerStatus, { color: config.color }]} numberOfLines={1}>
                     {statusLabel}
                  </Text>
               </View>
            </View>
            <TouchableOpacity style={styles.shareBtn}>
               <Ionicons name="share-outline" size={20} color={Colors.textPrimary} />
            </TouchableOpacity>
         </View>

         {data.isLocalOnly ? (
            <View style={styles.localBanner}>
               <Ionicons name="cloud-offline-outline" size={16} color={Colors.textSecondary} />
               <Text style={styles.localBannerText}>
                  Datos locales — sin conexión o pendiente de sincronizar
               </Text>
            </View>
         ) : null}

         {/* Parcel Selector if multiple exist */}
         {data.parcels.length > 1 && (
            <View style={styles.parcelSelector}>
               <Text style={[styles.selectorLabel, { color: Colors.textSecondary }]}>
                  Order contains {data.parcels.length} parcels:
               </Text>
               <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.selectorScroll}
               >
                  {data.parcels.map((p: any) => (
                     <TouchableOpacity
                        key={p.hbl}
                        style={[styles.selectorChip, selectedHbl === p.hbl && styles.selectorChipActive]}
                        onPress={() => setSelectedHbl(p.hbl)}
                     >
                        <Text style={[styles.selectorChipText, selectedHbl === p.hbl && styles.selectorChipTextActive]}>
                           {p.hbl}
                        </Text>
                     </TouchableOpacity>
                  ))}
               </ScrollView>
            </View>
         )}

         {/* Tab Bar */}
         <View style={styles.tabs}>
            {TABS.map((t) => (
               <TouchableOpacity
                  key={t.key}
                  style={[styles.tab, tab === t.key && styles.tabActive]}
                  onPress={() => setTab(t.key)}
               >
                  <Ionicons
                     name={t.icon as any}
                     size={14}
                     color={tab === t.key ? Colors.textPrimary : Colors.textMuted}
                  />
                  <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>{t.label}</Text>
               </TouchableOpacity>
            ))}
         </View>

         <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {/* TIMELINE TAB */}
            {tab === "timeline" && (
               <>
                  <View style={styles.timeline}>
                     {timelineEvents.map((event: any, idx: number, arr: any[]) => {
                        const eventSubtitle = getEventSubtitle(event);
                        const eventPhotos = getEventPhotoUrls(event);
                        const eventStatusKey = getEventStatusKey(event, event.status);
                        const eventConfig = getStatusConfig(eventStatusKey);
                        const isFirst = idx === 0;
                        const isLast = idx === arr.length - 1;

                        return (
                           <View key={idx} style={styles.timelineEntry}>
                              <View style={styles.timelineRail}>
                                 <View
                                    style={
                                       isFirst
                                          ? [styles.timelineNodeActive, { backgroundColor: eventConfig.color }]
                                          : styles.timelineNode
                                    }
                                 >
                                    {isFirst ? (
                                       <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                                    ) : null}
                                 </View>
                                 {!isLast ? <View style={styles.timelineConnector} /> : null}
                              </View>

                              <View style={styles.timelineMain}>
                                 <View style={styles.timelineBody}>
                                    <Text style={styles.timelineTimestamp}>{formatEventTimestamp(event)}</Text>
                                    <View style={styles.timelineBadgeRow}>
                                       <View style={styles.timelineBadge}>
                                          <Text style={styles.timelineBadgeText}>{getEventBadgeLabel(event)}</Text>
                                          {eventPhotos.length > 0 ? (
                                             <>
                                                <View style={styles.timelineBadgeDivider} />
                                                <TouchableOpacity
                                                   style={styles.timelineProofTap}
                                                   onPress={() => openPhotoGallery(eventPhotos, 0)}
                                                   activeOpacity={0.75}
                                                   accessibilityLabel={
                                                      eventPhotos.length === 1
                                                         ? "View delivery proof photo"
                                                         : `View ${eventPhotos.length} delivery proof photos`
                                                   }
                                                >
                                                   <Ionicons name="camera-outline" size={15} color={Colors.primary} />
                                                   {eventPhotos.length > 1 ? (
                                                      <Text style={styles.timelineProofCount}>{eventPhotos.length}</Text>
                                                   ) : null}
                                                </TouchableOpacity>
                                             </>
                                          ) : null}
                                       </View>
                                    </View>
                                    {eventSubtitle != null ? (
                                       <View style={styles.timelineDescWrap}>
                                          <Text style={styles.timelineDesc}>{eventSubtitle}</Text>
                                       </View>
                                    ) : null}
                                 </View>
                              </View>
                           </View>
                        );
                     })}
                  </View>

                  <View style={styles.proofWrap}>
                     {proofLocation ? (
                        <DeliveryMapSection
                           proofLocation={proofLocation}
                           Colors={Colors}
                           styles={styles}
                           onExpand={() => setIsMapModalVisible(true)}
                        />
                     ) : null}

                     <View style={styles.sectionHeader}>
                        <Ionicons name="camera" size={18} color={Colors.primary} />
                        <Text style={styles.sectionTitle}>Delivery Photos</Text>
                     </View>

                     {allPhotos.length > 0 ? (
                        <View style={styles.photoGrid}>
                           {allPhotos.map((p, i) => (
                              <TouchableOpacity
                                 key={i}
                                 style={styles.photoThumbWrap}
                                 onPress={() => openPhotoGallery(allPhotos, i)}
                              >
                                 <Image source={{ uri: p }} style={styles.photoThumb} />
                              </TouchableOpacity>
                           ))}
                        </View>
                     ) : (
                        <View style={styles.emptyProof}>
                           <Ionicons name="camera-outline" size={48} color={Colors.textMuted} />
                           <Text style={styles.emptyProofText}>No delivery photos available yet.</Text>
                           <Text style={styles.emptyProofSub}>
                              Proof of delivery will appear here once the package is delivered.
                           </Text>
                        </View>
                     )}
                  </View>
               </>
            )}

            {/* DETAILS TAB */}
            {tab === "details" && (
               <View style={styles.detailsWrap}>
                  <PackageSummaryCard fields={parcelFields} styles={styles} Colors={Colors} />
                  {proofLocation && statusKey === "DELIVERED" ? (
                     <DeliveryMapSection
                        proofLocation={proofLocation}
                        Colors={Colors}
                        styles={styles}
                        onExpand={() => setIsMapModalVisible(true)}
                     />
                  ) : null}
                  <ContactPersonCard
                     roleLabel="Customer"
                     roleIcon="person-outline"
                     person={customer}
                     styles={styles}
                     Colors={Colors}
                  />
                  <ContactPersonCard
                     roleLabel="Receiver"
                     roleIcon="people-outline"
                     person={receiver}
                     showAddress
                     styles={styles}
                     Colors={Colors}
                  />
                  {!hasCustomerCard && !hasReceiverCard && (
                     <View style={styles.emptyDetails}>
                        <Ionicons name="information-circle-outline" size={32} color={Colors.textMuted} />
                        <Text style={styles.emptyDetailsText}>Customer and receiver details are not available.</Text>
                     </View>
                  )}
               </View>
            )}

         </ScrollView>

         {/* FULL SCREEN MAP MODAL */}
         <Modal visible={isMapModalVisible} animationType="slide" transparent={false}>
            <View style={{ flex: 1, backgroundColor: "#000" }}>
               {proofLocation && (
                  <WebView
                     originWhitelist={["*"]}
                     javaScriptEnabled
                     domStorageEnabled
                     mixedContentMode="always"
                     style={{ flex: 1 }}
                     source={{ html: buildMapHtml(proofLocation, Colors.cyan, true) }}
                  />
               )}
               <TouchableOpacity
                  style={[styles.modalCloseBtn, { top: insets.top + 10 }]}
                  onPress={() => setIsMapModalVisible(false)}
               >
                  <Ionicons name="close" size={24} color="#fff" />
               </TouchableOpacity>
            </View>
         </Modal>

         {/* PHOTO GALLERY MODAL */}
         <Modal visible={selectedPhotoIndex !== null} animationType="fade" transparent={false}>
            <View style={{ flex: 1, backgroundColor: "#000" }}>
               <FlatList
                  data={galleryPhotos}
                  horizontal
                  pagingEnabled
                  initialScrollIndex={selectedPhotoIndex || 0}
                  getItemLayout={(data, index) => ({
                     length: width,
                     offset: width * index,
                     index,
                  })}
                  keyExtractor={(_, i) => i.toString()}
                  showsHorizontalScrollIndicator={false}
                  renderItem={({ item }) => (
                     <View style={{ width: width, height: "100%", justifyContent: "center" }}>
                        <Image source={{ uri: item }} style={{ width: "100%", height: "80%" }} resizeMode="contain" />
                     </View>
                  )}
               />
               <TouchableOpacity
                  style={[styles.modalCloseBtn, { top: insets.top + 10 }]}
                  onPress={closePhotoGallery}
               >
                  <Ionicons name="close" size={24} color="#fff" />
               </TouchableOpacity>
               <View style={styles.galleryCounter}>
                  <Text style={styles.galleryCounterText}>
                     {(selectedPhotoIndex || 0) + 1} / {galleryPhotos.length}
                  </Text>
               </View>
            </View>
         </Modal>
      </View>
   );
}

function makeStyles(Colors: AppColors) {
   return StyleSheet.create({
      container: {
         flex: 1,
         backgroundColor: Colors.bg,
      },
      header: {
         flexDirection: "row",
         alignItems: "center",
         paddingHorizontal: Spacing.md,
         paddingVertical: Spacing.sm,
         gap: Spacing.sm,
      },
      backBtn: {
         width: 40,
         height: 40,
         borderRadius: 999,
         backgroundColor: Colors.elevated,
         alignItems: "center",
         justifyContent: "center",
      },
      backBtnSmall: {
         marginTop: 20,
         padding: 10,
      },
      headerTitle: {
         fontSize: 16,
         fontWeight: "700",
         color: Colors.textPrimary,
         letterSpacing: 0.3,
      },
      headerStatusRow: {
         flexDirection: "row",
         alignItems: "center",
         gap: 4,
         marginTop: 2,
      },
      headerStatus: {
         fontSize: 12,
         fontWeight: "600",
      },
      shareBtn: {
         width: 40,
         height: 40,
         borderRadius: 999,
         backgroundColor: Colors.elevated,
         alignItems: "center",
         justifyContent: "center",
      },
      localBanner: {
         flexDirection: "row",
         alignItems: "center",
         gap: Spacing.xs,
         marginHorizontal: Spacing.md,
         marginBottom: Spacing.xs,
         paddingHorizontal: Spacing.sm,
         paddingVertical: Spacing.xs,
         borderRadius: Radius.sm,
         backgroundColor: Colors.elevated,
      },
      localBannerText: {
         flex: 1,
         fontSize: 12,
         fontWeight: "500",
         color: Colors.textSecondary,
      },
      tabs: {
         flexDirection: "row",
         marginHorizontal: Spacing.md,
         backgroundColor: Colors.elevated,
         borderRadius: Radius.lg,
         borderWidth: 1,
         borderColor: Colors.cardBorder,
         padding: 3,
         gap: 4,
         marginTop: Spacing.xs,
         marginBottom: Spacing.sm,
      },
      tab: {
         flex: 1,
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         gap: 5,
         paddingVertical: 9,
         borderRadius: Radius.md,
      },
      tabActive: {
         backgroundColor: Colors.card,
         borderWidth: 1,
         borderColor: Colors.cardBorder,
      },
      tabText: {
         fontSize: 12,
         fontWeight: "600",
         color: Colors.textMuted,
      },
      tabTextActive: {
         color: Colors.textPrimary,
         fontWeight: "700",
      },
      body: {
         paddingHorizontal: Spacing.md,
         paddingBottom: 40,
      },
      timeline: {
         paddingTop: Spacing.xs,
      },
      timelineEntry: {
         flexDirection: "row",
         gap: 14,
      },
      timelineRail: {
         width: 28,
         alignItems: "center",
      },
      timelineNode: {
         width: 14,
         height: 14,
         borderRadius: 7,
         borderWidth: 2,
         borderColor: Colors.cardBorder,
         backgroundColor: Colors.bg,
         zIndex: 1,
      },
      timelineNodeActive: {
         width: 22,
         height: 22,
         borderRadius: 11,
         alignItems: "center",
         justifyContent: "center",
         zIndex: 1,
      },
      timelineConnector: {
         width: 2,
         flex: 1,
         backgroundColor: Colors.cardBorder,
         marginVertical: 4,
         minHeight: 28,
      },
      timelineMain: {
         flex: 1,
         minWidth: 0,
      },
      timelineBody: {
         minWidth: 0,
         paddingBottom: Spacing.lg,
         gap: 6,
      },
      timelineBadgeRow: {
         alignSelf: "flex-start",
         marginTop: 6,
         marginBottom: 2,
      },
      timelineBadge: {
         flexDirection: "row",
         alignItems: "center",
         paddingLeft: 10,
         paddingRight: 8,
         paddingVertical: 5,
         borderRadius: Radius.full,
         backgroundColor: Colors.elevated,
         borderWidth: 1,
         borderColor: Colors.cardBorder,
      },
      timelineBadgeDivider: {
         width: 1,
         height: 14,
         backgroundColor: Colors.cardBorder,
         marginHorizontal: 8,
      },
      timelineProofTap: {
         flexDirection: "row",
         alignItems: "center",
         gap: 3,
         paddingVertical: 2,
         paddingHorizontal: 2,
      },
      timelineProofCount: {
         fontSize: 11,
         fontWeight: "700",
         color: Colors.primary,
      },
      timelineTimestamp: {
         fontSize: 11,
         fontWeight: "600",
         color: Colors.textMuted,
         letterSpacing: 0.5,
         textTransform: "uppercase",
         marginBottom: 4,
      },
      timelineDescWrap: {
         width: "100%",
         marginTop: 8,
         paddingRight: Spacing.md,
      },
      timelineDesc: {
         fontSize: 13,
         fontWeight: "400",
         color: Colors.textSecondary,
         lineHeight: 20,
      },
      timelineBadgeText: {
         fontSize: 10,
         fontWeight: "700",
         letterSpacing: 0.6,
         color: Colors.textSecondary,
      },
      detailsGrid: {
         gap: Spacing.xs,
      },
      detailsWrap: {
         gap: Spacing.md,
      },
      packageCard: {
         backgroundColor: Colors.card,
         borderRadius: Radius.md,
         borderWidth: 1,
         borderColor: Colors.cardBorder,
         overflow: "hidden",
      },
      packageCardHeader: {
         flexDirection: "row",
         alignItems: "center",
         gap: Spacing.sm,
         paddingHorizontal: Spacing.md,
         paddingVertical: Spacing.sm,
      },
      packageCardEyebrow: {
         fontSize: 10,
         fontWeight: "700",
         color: Colors.textMuted,
         textTransform: "uppercase",
         letterSpacing: 0.6,
         marginBottom: 2,
      },
      packageStatusText: {
         fontSize: 15,
         fontWeight: "700",
      },
      statusBadge: {
         width: 32,
         height: 32,
         borderRadius: 16,
         alignItems: "center",
         justifyContent: "center",
      },
      packageDivider: {
         height: StyleSheet.hairlineWidth,
         backgroundColor: Colors.cardBorder,
      },
      packageRow: {
         flexDirection: "row",
         alignItems: "flex-start",
         justifyContent: "space-between",
         gap: Spacing.md,
         paddingHorizontal: Spacing.md,
         paddingVertical: 11,
      },
      packageRowLeft: {
         flexDirection: "row",
         alignItems: "center",
         gap: 6,
         width: 130,
      },
      packageRowLabel: {
         fontSize: 12,
         color: Colors.textMuted,
         fontWeight: "600",
      },
      packageRowValue: {
         flex: 1,
         fontSize: 13,
         color: Colors.textPrimary,
         fontWeight: "600",
         textAlign: "right",
      },
      contactSection: {
         gap: Spacing.xs,
      },
      contactCard: {
         backgroundColor: Colors.card,
         borderRadius: Radius.md,
         borderWidth: 1,
         borderColor: Colors.cardBorder,
         overflow: "hidden",
         paddingBottom: Spacing.sm,
      },
      contactName: {
         fontSize: 16,
         fontWeight: "700",
         color: Colors.textPrimary,
         paddingHorizontal: Spacing.md,
         paddingTop: Spacing.md,
         paddingBottom: Spacing.sm,
      },
      contactInfoRow: {
         flexDirection: "row",
         alignItems: "center",
         gap: 8,
         paddingHorizontal: Spacing.md,
         paddingVertical: 10,
      },
      contactInfoLabel: {
         fontSize: 11,
         fontWeight: "700",
         color: Colors.textMuted,
         textTransform: "uppercase",
         letterSpacing: 0.4,
         minWidth: 52,
      },
      contactInfoValue: {
         flex: 1,
         fontSize: 14,
         fontWeight: "600",
         color: Colors.textPrimary,
         textAlign: "right",
      },
      contactPhoneBlock: {
         gap: 2,
      },
      contactActions: {
         flexDirection: "row",
         gap: Spacing.sm,
         paddingHorizontal: Spacing.md,
         paddingBottom: Spacing.sm,
      },
      callBtnSingle: {
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         gap: 7,
         backgroundColor: Colors.card,
         borderWidth: 1,
         borderColor: Colors.cardBorder,
         paddingVertical: 11,
         borderRadius: Radius.pill,
         marginHorizontal: Spacing.md,
         marginBottom: Spacing.sm,
      },
      callBtn: {
         flex: 1,
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         gap: 7,
         backgroundColor: Colors.card,
         borderWidth: 1,
         borderColor: Colors.cardBorder,
         paddingVertical: 11,
         borderRadius: Radius.pill,
      },
      whatsappBtn: {
         flex: 1,
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "center",
         gap: 7,
         backgroundColor: "#25D366",
         paddingVertical: 11,
         borderRadius: Radius.pill,
      },
      contactBtnText: {
         color: Colors.textPrimary,
         fontSize: 14,
         fontWeight: "700",
      },
      contactBtnTextLight: {
         color: "#FFFFFF",
         fontSize: 14,
         fontWeight: "700",
      },
      detailSection: {
         gap: Spacing.xs,
      },
      emptyDetails: {
         alignItems: "center",
         justifyContent: "center",
         paddingVertical: 24,
         gap: 8,
      },
      emptyDetailsText: {
         fontSize: 13,
         color: Colors.textMuted,
         textAlign: "center",
         paddingHorizontal: 24,
      },
      detailRow: {
         flexDirection: "row",
         alignItems: "center",
         backgroundColor: Colors.card,
         borderRadius: Radius.md,
         borderWidth: 1,
         borderColor: Colors.cardBorder,
         paddingHorizontal: Spacing.md,
         paddingVertical: 10,
         gap: Spacing.sm,
      },
      detailIconWrap: {
         width: 28,
         height: 28,
         borderRadius: Radius.sm,
         backgroundColor: Colors.elevated,
         alignItems: "center",
         justifyContent: "center",
      },
      detailLabel: {
         fontSize: 11,
         color: Colors.textMuted,
         fontWeight: "600",
         textTransform: "uppercase",
         letterSpacing: 0.5,
         marginBottom: 3,
      },
      detailValue: {
         fontSize: 14,
         color: Colors.textPrimary,
         fontWeight: "600",
      },
      detailValueLink: {
         color: Colors.primary,
      },
      detailCallBtn: {
         width: 40,
         height: 40,
         borderRadius: 20,
         backgroundColor: Colors.primary + "18",
         alignItems: "center",
         justifyContent: "center",
      },
      parcelSelector: {
         paddingHorizontal: Spacing.md,
         paddingBottom: Spacing.md,
      },
      selectorLabel: {
         fontSize: 12,
         fontWeight: "700",
         color: Colors.textSecondary,
         marginBottom: 10,
      },
      selectorScroll: {
         gap: Spacing.sm,
         paddingRight: 20,
      },
      selectorChip: {
         paddingHorizontal: 16,
         paddingVertical: 8,
         borderRadius: Radius.full,
         backgroundColor: Colors.card,
         borderWidth: 1,
         borderColor: Colors.cardBorder,
      },
      selectorChipActive: {
         backgroundColor: Colors.card,
         borderColor: Colors.textMuted,
      },
      selectorChipText: {
         fontSize: 12,
         color: Colors.textMuted,
         fontWeight: "600",
      },
      selectorChipTextActive: {
         color: Colors.textPrimary,
         fontWeight: "700",
      },
      proofWrap: {
         marginTop: Spacing.lg,
         paddingTop: Spacing.lg,
         borderTopWidth: 1,
         borderTopColor: Colors.cardBorder,
         gap: Spacing.lg,
      },
      mapSection: {
         gap: Spacing.sm,
      },
      sectionHeader: {
         flexDirection: "row",
         alignItems: "center",
         gap: 8,
         marginBottom: 4,
      },
      sectionTitle: {
         fontSize: 14,
         fontWeight: "800",
         color: Colors.textPrimary,
         textTransform: "uppercase",
         letterSpacing: 0.5,
      },
      mapContainer: {
         height: 300,
         borderRadius: Radius.lg,
         overflow: "hidden",
         borderWidth: 1,
         borderColor: Colors.cardBorder,
         backgroundColor: "#000",
         position: "relative",
      },
      mapOverlay: {
         position: "absolute",
         top: 0,
         left: 0,
         right: 0,
         height: 40,
      },
      expandMapBtn: {
         position: "absolute",
         bottom: 12,
         right: 12,
         width: 36,
         height: 36,
         borderRadius: 18,
         backgroundColor: "rgba(0,0,0,0.5)",
         alignItems: "center",
         justifyContent: "center",
         borderWidth: 1,
         borderColor: "rgba(255,255,255,0.2)",
      },
      mapHint: {
         fontSize: 12,
         fontStyle: "italic",
         textAlign: "center",
         color: Colors.textSecondary,
      },
      modalCloseBtn: {
         position: "absolute",
         right: 20,
         width: 44,
         height: 44,
         borderRadius: 22,
         backgroundColor: "rgba(0,0,0,0.6)",
         alignItems: "center",
         justifyContent: "center",
         zIndex: 10,
      },
      galleryCounter: {
         position: "absolute",
         bottom: 40,
         width: "100%",
         alignItems: "center",
      },
      galleryCounterText: {
         color: "#fff",
         fontSize: 14,
         fontWeight: "700",
         backgroundColor: "rgba(0,0,0,0.5)",
         paddingHorizontal: 16,
         paddingVertical: 6,
         borderRadius: 20,
      },
      photoGrid: {
         flexDirection: "row",
         flexWrap: "wrap",
         gap: 12,
      },
      photoThumbWrap: {
         width: (width - 48 - 12) / 2,
         aspectRatio: 3 / 4,
         borderRadius: Radius.lg,
         overflow: "hidden",
         backgroundColor: Colors.card,
         borderWidth: 1,
         borderColor: Colors.cardBorder,
      },
      photoThumb: {
         width: "100%",
         height: "100%",
      },
      emptyProof: {
         alignItems: "center",
         justifyContent: "center",
         paddingVertical: 60,
         gap: 12,
      },
      emptyProofText: {
         fontSize: 16,
         fontWeight: "700",
         color: Colors.textPrimary,
      },
      emptyProofSub: {
         fontSize: 13,
         color: Colors.textMuted,
         textAlign: "center",
         paddingHorizontal: 40,
         lineHeight: 20,
      },
   });
}
