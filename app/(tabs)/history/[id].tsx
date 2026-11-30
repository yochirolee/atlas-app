import React, { useState, useEffect, useCallback } from "react";
import {
   View,
   Text,
   ScrollView,
   StyleSheet,
   TouchableOpacity,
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
import { getEventStatusKey, getEventSubtitle, getLatestEvent, getDeliveryCoordinates, sortEventsNewestFirst, formatEventTimestamp, getEventBadgeLabel, getEventLabel, getEventPhotoUrls, getEventTimestamp } from "../../../lib/tracking-events";
import { formatTimestampParts } from "../../../lib/parse-timestamp";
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
import { lumaCardStyle } from "../../../components/luma-ui";
import { resolveParcelPhotos } from "../../../lib/resolve-parcel-photos";

const { width } = Dimensions.get("window");
const TIMELINE_PREVIEW_COUNT = 4;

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

function personHasContent(person: PersonLike | undefined, withAddress: boolean): boolean {
   if (!person) return false;
   return !!(
      formatPersonName(person) ||
      getPersonCi(person) ||
      formatPersonPhone(person) ||
      (withAddress && (formatCityProvince(person) || getPersonAddress(person)))
   );
}

function DetailsSection({
   customer,
   receiver,
   fields,
   styles,
   Colors,
}: {
   customer: PersonLike | undefined;
   receiver: PersonLike | undefined;
   fields: DetailField[];
   styles: ReturnType<typeof makeStyles>;
   Colors: AppColors;
}): React.JSX.Element {
   const hasCustomer = personHasContent(customer, false);
   const hasReceiver = personHasContent(receiver, true);
   const people: Array<{ role: string; person: PersonLike | undefined; withAddress: boolean }> = [];
   if (hasCustomer) people.push({ role: "Customer", person: customer, withAddress: false });
   if (hasReceiver) people.push({ role: "Receiver", person: receiver, withAddress: true });
   const visibleFields = fields.filter((f) => f.value && f.value !== "--" && f.label !== "Description");

   const infoLine = (icon: string, text: string, key: string): React.JSX.Element => (
      <View key={key} style={styles.personLine}>
         <Ionicons name={icon as any} size={14} color={Colors.textMuted} style={styles.personLineIcon} />
         <Text style={styles.personLineText}>{text}</Text>
      </View>
   );

   return (
      <View style={styles.detailsWrap}>
         {visibleFields.length > 0 ? (
            <View style={styles.factGrid}>
               {visibleFields.map((row) => (
                  <View
                     key={row.label}
                     style={[styles.factTile, row.label === "Destination" && styles.factTileWide]}
                  >
                     <View style={styles.factIcon}>
                        <Ionicons name={row.icon as any} size={16} color={Colors.primary} />
                     </View>
                     <Text style={styles.factLabel}>{row.label}</Text>
                     <Text style={styles.factValue} numberOfLines={2}>
                        {row.value}
                     </Text>
                  </View>
               ))}
            </View>
         ) : null}

         <View style={styles.detailsCard}>
            {people.map((row, index) => {
               const name = formatPersonName(row.person);
               const ci = getPersonCi(row.person);
               const phone = formatPersonPhone(row.person);
               const location = row.withAddress ? formatCityProvince(row.person) : null;
               const address = row.withAddress ? getPersonAddress(row.person) : null;
               const initials = (name || row.role)
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((part) => part.charAt(0).toUpperCase())
                  .join("");

               return (
                  <View key={row.role}>
                     {index > 0 ? <View style={styles.detailsDividerInset} /> : null}
                     <View style={styles.peopleRow}>
                        <View style={styles.personAvatar}>
                           <Text style={styles.personAvatarText}>{initials}</Text>
                        </View>
                        <View style={styles.peopleMain}>
                           <Text style={styles.peopleRole}>{row.role}</Text>
                           <Text style={styles.peopleName} numberOfLines={2}>
                              {name || "—"}
                           </Text>
                           <View style={styles.personLines}>
                              {phone ? infoLine("call-outline", phone, "phone") : null}
                              {ci ? infoLine("card-outline", `CI ${ci}`, "ci") : null}
                              {location ? infoLine("navigate-outline", location, "location") : null}
                              {address ? infoLine("home-outline", address, "address") : null}
                           </View>
                        </View>
                        {phone ? (
                           <View style={styles.peopleActions}>
                              <TouchableOpacity
                                 style={styles.peopleActionBtn}
                                 onPress={() => dialPhoneNumber(phone)}
                                 activeOpacity={0.8}
                                 accessibilityLabel={`Call ${row.role}`}
                              >
                                 <Ionicons name="call" size={16} color={Colors.primary} />
                              </TouchableOpacity>
                              <TouchableOpacity
                                 style={[styles.peopleActionBtn, styles.peopleWhatsAppBtn]}
                                 onPress={() => openWhatsApp(phone)}
                                 activeOpacity={0.8}
                                 accessibilityLabel={`WhatsApp ${row.role}`}
                              >
                                 <Ionicons name="logo-whatsapp" size={17} color="#25D366" />
                              </TouchableOpacity>
                           </View>
                        ) : null}
                     </View>
                  </View>
               );
            })}

            {people.length === 0 ? (
               <View style={styles.peopleRow}>
                  <Text style={styles.personLineText}>Customer and receiver details are not available.</Text>
               </View>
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
   const [selectedHbl, setSelectedHbl] = useState<string | null>(hbl || null);
   const [localPhotos, setLocalPhotos] = useState<string[]>([]);
   const [deliveryLocation, setDeliveryLocation] = useState<{ latitude: number; longitude: number } | null>(null);
   const [isMapModalVisible, setIsMapModalVisible] = useState(false);
   const [timelineExpanded, setTimelineExpanded] = useState(false);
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
      { label: "Agency", value: agencyName, icon: "business-outline" },
      { label: "Description", value: parcel.description || "--", icon: "document-text-outline" },
      { label: "Weight", value: parcelWeight ? `${parcelWeight} lbs` : "--", icon: "scale-outline" },
      { label: "Destination", value: destination, icon: "location-outline" },
   ];

   const updatedLabel = lastEvent ? formatEventTimestamp(lastEvent) : null;

   return (
      <View style={[styles.container, { paddingTop: insets.top }]}>

         <View style={styles.header}>
            <TouchableOpacity style={styles.backBtn} onPress={handleBack}>
               <Ionicons name="chevron-back" size={22} color={Colors.textPrimary} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
               <Text style={styles.headerTitle} numberOfLines={1}>
                  {trackingNumber || "Parcel Details"}
               </Text>
               {orderId ? (
                  <Text style={styles.headerSub} numberOfLines={1}>
                     Order #{orderId}
                  </Text>
               ) : null}
            </View>
         </View>

         {data.isLocalOnly ? (
            <View style={styles.localBanner}>
               <Ionicons name="cloud-offline-outline" size={16} color={Colors.textSecondary} />
               <Text style={styles.localBannerText}>
                  Datos locales — sin conexión o pendiente de sincronizar
               </Text>
            </View>
         ) : null}

         {data.parcels.length > 1 && (
            <View style={styles.parcelSelector}>
               <Text style={[styles.selectorLabel, { color: Colors.textSecondary }]}>
                  Order contains {data.parcels.length} parcels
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

         <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
            {/* Status hero */}
            <View style={styles.heroCard}>
               <View style={[styles.heroIcon, { backgroundColor: config.color + "18" }]}>
                  <Ionicons name={config.icon as any} size={22} color={config.color} />
               </View>
               <View style={styles.heroText}>
                  <Text style={[styles.heroStatus, { color: config.color }]}>{statusLabel}</Text>
                  <Text style={styles.heroDescription} numberOfLines={3}>
                     {parcel.description || "Sin descripción"}
                  </Text>
                  {updatedLabel ? <Text style={styles.heroUpdated}>Updated {updatedLabel}</Text> : null}
               </View>
            </View>

            <Text style={styles.blockTitle}>Details</Text>
            <DetailsSection
               customer={customer}
               receiver={receiver}
               fields={parcelFields}
               styles={styles}
               Colors={Colors}
            />

            {/* Timeline */}
            {timelineEvents.length > 0 ? (
               <View style={styles.timelineCard}>
                  <View style={styles.timelineHeader}>
                     <Text style={styles.timelineHeaderTitle}>Timeline</Text>
                     {timelineEvents.length > TIMELINE_PREVIEW_COUNT ? (
                        <TouchableOpacity
                           onPress={() => setTimelineExpanded((v) => !v)}
                           hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                           <Text style={styles.timelineHeaderAction}>
                              {timelineExpanded ? "See less" : "See more"}
                           </Text>
                        </TouchableOpacity>
                     ) : null}
                  </View>

                  {(timelineExpanded ? timelineEvents : timelineEvents.slice(0, TIMELINE_PREVIEW_COUNT)).map(
                     (event: any, idx: number, arr: any[]) => {
                        const eventSubtitle = getEventSubtitle(event);
                        const eventPhotos = getEventPhotoUrls(event);
                        const eventConfig = getStatusConfig(getEventStatusKey(event, event.status));
                        const nextConfig =
                           idx < arr.length - 1
                              ? getStatusConfig(getEventStatusKey(arr[idx + 1], arr[idx + 1].status))
                              : null;
                        const isLatest = idx === 0;
                        const isLast = idx === arr.length - 1;
                        const parts = formatTimestampParts(getEventTimestamp(event));

                        return (
                           <View key={idx} style={styles.timelineEntry}>
                              <View style={styles.timelineRail}>
                                 <View style={[styles.timelineNode, { borderColor: eventConfig.color }]}>
                                    {isLatest ? (
                                       <View style={[styles.timelineNodeDot, { backgroundColor: eventConfig.color }]} />
                                    ) : null}
                                 </View>
                                 {!isLast ? (
                                    <View
                                       style={[
                                          styles.timelineConnector,
                                          { backgroundColor: (nextConfig?.color ?? eventConfig.color) + "66" },
                                       ]}
                                    />
                                 ) : null}
                              </View>

                              <View style={[styles.timelineBody, isLast && styles.timelineBodyLast]}>
                                 <View style={styles.timelineRow}>
                                    <View style={styles.timelineText}>
                                       <Text style={styles.timelineKicker} numberOfLines={1}>
                                          {getEventBadgeLabel(event).toLowerCase()}
                                       </Text>
                                       <Text style={styles.timelineTitle} numberOfLines={2}>
                                          {getEventLabel(event)}
                                       </Text>
                                    </View>
                                    <View style={styles.timelineWhen}>
                                       <Text style={styles.timelineTime}>{parts?.time ?? formatEventTimestamp(event)}</Text>
                                       {parts ? <Text style={styles.timelineDay}>{parts.day}</Text> : null}
                                    </View>
                                 </View>

                                 {eventSubtitle != null ? <Text style={styles.timelineDesc}>{eventSubtitle}</Text> : null}

                                 {eventPhotos.length > 0 ? (
                                    <TouchableOpacity
                                       style={styles.timelineProofTap}
                                       onPress={() => openPhotoGallery(eventPhotos, 0)}
                                       activeOpacity={0.75}
                                    >
                                       <Ionicons name="camera-outline" size={14} color={Colors.textPrimary} />
                                       <Text style={styles.timelineProofCount}>
                                          {eventPhotos.length} photo{eventPhotos.length > 1 ? "s" : ""}
                                       </Text>
                                    </TouchableOpacity>
                                 ) : null}
                              </View>
                           </View>
                        );
                     },
                  )}
               </View>
            ) : null}

            {/* Delivery proof */}
            {(proofLocation || allPhotos.length > 0) && (
               <>
                  <Text style={styles.blockTitle}>Delivery proof</Text>
                  <View style={styles.proofWrap}>
                     {proofLocation ? (
                        <DeliveryMapSection
                           proofLocation={proofLocation}
                           Colors={Colors}
                           styles={styles}
                           onExpand={() => setIsMapModalVisible(true)}
                        />
                     ) : null}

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
                           <Ionicons name="camera-outline" size={36} color={Colors.textMuted} />
                           <Text style={styles.emptyProofText}>No delivery photos yet</Text>
                        </View>
                     )}
                  </View>
               </>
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
         ...lumaCardStyle(Colors),
         width: 38,
         height: 38,
         borderRadius: 999,
         alignItems: "center",
         justifyContent: "center",
      },
      backBtnSmall: {
         marginTop: 20,
         padding: 10,
      },
      headerTitle: {
         fontSize: 17,
         fontWeight: "700",
         color: Colors.textPrimary,
         letterSpacing: -0.2,
      },
      headerSub: {
         fontSize: 13,
         fontWeight: "500",
         color: Colors.textMuted,
         marginTop: 1,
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
      body: {
         paddingHorizontal: Spacing.md,
         paddingBottom: 48,
         gap: Spacing.sm,
      },
      heroCard: {
         flexDirection: "row",
         alignItems: "flex-start",
         gap: 14,
         ...lumaCardStyle(Colors),
         padding: Spacing.md,
         marginTop: Spacing.xs,
      },
      heroIcon: {
         width: 44,
         height: 44,
         borderRadius: 22,
         alignItems: "center",
         justifyContent: "center",
      },
      heroText: {
         flex: 1,
         minWidth: 0,
         gap: 4,
      },
      heroStatus: {
         fontSize: 15,
         fontWeight: "700",
         letterSpacing: -0.2,
      },
      heroDescription: {
         fontSize: 16,
         fontWeight: "400",
         color: Colors.textPrimary,
         lineHeight: 22,
         letterSpacing: -0.2,
      },
      heroUpdated: {
         fontSize: 12,
         fontWeight: "500",
         color: Colors.textMuted,
         marginTop: 2,
      },
      blockTitle: {
         fontSize: 20,
         fontWeight: "700",
         color: Colors.textPrimary,
         letterSpacing: -0.3,
         marginTop: Spacing.md,
         marginBottom: 4,
         marginLeft: 2,
      },
      timelineCard: {
         ...lumaCardStyle(Colors),
         paddingHorizontal: Spacing.md + 2,
         paddingTop: Spacing.md + 2,
         paddingBottom: Spacing.sm,
         marginTop: Spacing.md,
      },
      timelineHeader: {
         flexDirection: "row",
         alignItems: "center",
         justifyContent: "space-between",
         marginBottom: Spacing.md + 2,
      },
      timelineHeaderTitle: {
         fontSize: 20,
         fontWeight: "700",
         color: Colors.textPrimary,
         letterSpacing: -0.2,
      },
      timelineHeaderAction: {
         fontSize: 14,
         fontWeight: "500",
         color: Colors.textMuted,
      },
      timelineEntry: {
         flexDirection: "row",
         gap: 14,
      },
      timelineRail: {
         width: 14,
         alignItems: "center",
         paddingTop: 4,
      },
      timelineNode: {
         width: 14,
         height: 14,
         borderRadius: 7,
         borderWidth: 2,
         backgroundColor: Colors.card,
         alignItems: "center",
         justifyContent: "center",
         zIndex: 1,
      },
      timelineNodeDot: {
         width: 6,
         height: 6,
         borderRadius: 3,
      },
      timelineConnector: {
         width: 2,
         flex: 1,
         minHeight: 24,
         marginVertical: 3,
         borderRadius: 1,
      },
      timelineBody: {
         flex: 1,
         minWidth: 0,
         paddingBottom: Spacing.lg,
         gap: 6,
      },
      timelineBodyLast: {
         paddingBottom: Spacing.sm,
      },
      timelineRow: {
         flexDirection: "row",
         alignItems: "flex-start",
         gap: Spacing.sm,
      },
      timelineText: {
         flex: 1,
         minWidth: 0,
         gap: 2,
      },
      timelineKicker: {
         fontSize: 12,
         fontWeight: "500",
         color: Colors.textMuted,
         textTransform: "capitalize",
      },
      timelineTitle: {
         fontSize: 15,
         fontWeight: "700",
         color: Colors.textPrimary,
         letterSpacing: -0.2,
      },
      timelineWhen: {
         alignItems: "flex-end",
         gap: 2,
      },
      timelineTime: {
         fontSize: 14,
         fontWeight: "600",
         color: Colors.textPrimary,
         fontVariant: ["tabular-nums"],
      },
      timelineDay: {
         fontSize: 12,
         fontWeight: "500",
         color: Colors.textMuted,
      },
      timelineDesc: {
         fontSize: 13,
         fontWeight: "400",
         color: Colors.textSecondary,
         lineHeight: 19,
      },
      timelineProofTap: {
         flexDirection: "row",
         alignItems: "center",
         alignSelf: "flex-start",
         gap: 5,
         paddingVertical: 5,
         paddingHorizontal: 10,
         borderRadius: Radius.full,
         backgroundColor: Colors.elevated,
         marginTop: 2,
      },
      timelineProofCount: {
         fontSize: 12,
         fontWeight: "600",
         color: Colors.textPrimary,
      },
      detailsGrid: {
         gap: Spacing.xs,
      },
      detailsWrap: {
         gap: Spacing.sm + 2,
      },
      factGrid: {
         flexDirection: "row",
         flexWrap: "wrap",
         gap: Spacing.sm + 2,
      },
      factTile: {
         ...lumaCardStyle(Colors),
         flexGrow: 1,
         flexBasis: "45%",
         padding: 14,
         gap: 2,
      },
      factTileWide: {
         flexBasis: "100%",
      },
      factIcon: {
         width: 30,
         height: 30,
         borderRadius: 15,
         backgroundColor: Colors.primaryDim,
         alignItems: "center",
         justifyContent: "center",
         marginBottom: 8,
      },
      factLabel: {
         fontSize: 12,
         fontWeight: "500",
         color: Colors.textMuted,
      },
      factValue: {
         fontSize: 16,
         fontWeight: "700",
         color: Colors.textPrimary,
         letterSpacing: -0.2,
      },
      detailsCard: {
         ...lumaCardStyle(Colors),
      },
      detailsDivider: {
         height: StyleSheet.hairlineWidth,
         backgroundColor: Colors.separator,
      },
      detailsDividerInset: {
         height: StyleSheet.hairlineWidth,
         backgroundColor: Colors.separator,
         marginLeft: Spacing.md + 44 + 12,
      },
      peopleRow: {
         flexDirection: "row",
         alignItems: "flex-start",
         gap: 12,
         paddingHorizontal: Spacing.md,
         paddingVertical: 16,
      },
      personAvatar: {
         width: 44,
         height: 44,
         borderRadius: 22,
         backgroundColor: Colors.elevated,
         alignItems: "center",
         justifyContent: "center",
      },
      personAvatarText: {
         fontSize: 15,
         fontWeight: "700",
         color: Colors.textPrimary,
      },
      peopleMain: {
         flex: 1,
         minWidth: 0,
      },
      peopleRole: {
         fontSize: 12,
         fontWeight: "500",
         color: Colors.textMuted,
      },
      peopleName: {
         fontSize: 17,
         fontWeight: "700",
         color: Colors.textPrimary,
         letterSpacing: -0.3,
         marginTop: 1,
      },
      personLines: {
         marginTop: 8,
         gap: 6,
      },
      personLine: {
         flexDirection: "row",
         alignItems: "flex-start",
         gap: 8,
      },
      personLineIcon: {
         marginTop: 2,
      },
      personLineText: {
         flex: 1,
         fontSize: 14,
         lineHeight: 19,
         color: Colors.textSecondary,
      },
      peopleActions: {
         gap: 8,
      },
      peopleActionBtn: {
         width: 38,
         height: 38,
         borderRadius: 19,
         alignItems: "center",
         justifyContent: "center",
         backgroundColor: Colors.primaryDim,
      },
      peopleWhatsAppBtn: {
         backgroundColor: "rgba(37,211,102,0.14)",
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
         ...lumaCardStyle(Colors),
         borderRadius: Radius.xl,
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
         borderWidth: StyleSheet.hairlineWidth,
         borderColor: Colors.cardBorder,
      },
      selectorChipActive: {
         backgroundColor: Colors.primary,
         borderColor: Colors.primary,
      },
      selectorChipText: {
         fontSize: 12,
         color: Colors.textMuted,
         fontWeight: "600",
      },
      selectorChipTextActive: {
         color: Colors.primaryText,
         fontWeight: "700",
      },
      proofWrap: {
         marginTop: Spacing.lg,
         paddingTop: Spacing.lg,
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
         fontSize: 20,
         fontWeight: "700",
         color: Colors.textPrimary,
         letterSpacing: -0.3,
      },
      mapContainer: {
         height: 300,
         borderRadius: Radius.card,
         overflow: "hidden",
         borderWidth: StyleSheet.hairlineWidth,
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
         borderRadius: Radius.xl,
         overflow: "hidden",
         backgroundColor: Colors.card,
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
