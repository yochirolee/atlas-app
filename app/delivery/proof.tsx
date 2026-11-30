import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  ActivityIndicator,
  Image,
  ScrollView,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { Radius, AppColors } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { useScannerChrome } from '../../hooks/useScannerChrome';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createStopWithPhotos } from '../../services/delivery-db';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { prepareDeliveryPhoto } from '../../lib/prepare-delivery-photo';
import { requestDeliverySync } from '../../services/delivery-sync';
import NetInfo from '@react-native-community/netinfo';
import { isNetworkOnline } from '../../lib/is-network-online';
import { invalidateLocalParcelQueries } from '../../hooks/useParcels';
import { packageKeys } from '../../hooks/useTracking';
import { localDeliveryKeys } from '../../hooks/useLocalDelivery';

const LOCATION_TIMEOUT_ONLINE_MS = 4_000;

type Coords = Location.LocationObject['coords'];

function parseParcelIds(raw: string | undefined): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is number => typeof id === 'number' && Number.isFinite(id));
  } catch {
    return [];
  }
}

async function checkOnline(): Promise<boolean> {
  const state = await NetInfo.fetch();
  return isNetworkOnline(state);
}

async function getLastKnownCoords(): Promise<Coords | null> {
  const lastKnown = await Location.getLastKnownPositionAsync();
  return lastKnown?.coords ?? null;
}

/** Background GPS — never blocks UI for long; skips fix offline. */
async function resolveDeliveryLocationBackground(): Promise<Coords | null> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return null;

  const cached = await getLastKnownCoords();
  if (cached) return cached;

  const online = await checkOnline();
  if (!online) return null;

  try {
    const loc = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Location timeout')), LOCATION_TIMEOUT_ONLINE_MS);
      }),
    ]);
    return loc.coords;
  } catch {
    return null;
  }
}

/** On save: use cached coords only when offline — no network/GPS wait. */
async function resolveDeliveryLocationForSave(existing: Coords | null): Promise<Coords | null> {
  if (existing) return existing;

  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return null;

  const cached = await getLastKnownCoords();
  if (cached) return cached;

  const online = await checkOnline();
  if (!online) return null;

  try {
    const loc = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Lowest }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Location timeout')), LOCATION_TIMEOUT_ONLINE_MS);
      }),
    ]);
    return loc.coords;
  } catch {
    return null;
  }
}

export default function Proof() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const { Colors } = useTheme();
  const chrome = useScannerChrome();
  const styles = makeStyles(Colors, chrome);
  const { ids } = useLocalSearchParams<{ ids: string }>();
  const parcelIds = parseParcelIds(ids);
  
  const DRAFT_KEY = `proof_draft_${parcelIds.sort().join('_')}`;

  const [photos, setPhotos] = useState<string[]>([]);
  const [location, setLocation] = useState<Location.LocationObject['coords'] | null>(null);
  const [isTakingPhoto, setIsTakingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showCamera, setShowCamera] = useState(true);
  const [cameraReady, setCameraReady] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const takingPhotoRef = useRef(false);
  const savingRef = useRef(false);

  // Capture GPS in background — transparent to the courier
  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        const draft = await AsyncStorage.getItem(DRAFT_KEY);
        if (draft) {
          const { photos: draftPhotos, location: draftLoc } = JSON.parse(draft);
          if (draftPhotos?.length) setPhotos([...new Set(draftPhotos as string[])]);
          if (draftLoc) setLocation(draftLoc);
          if (draftPhotos?.length > 0) setShowCamera(false);
        }
      } catch (e) {
        console.error('Error loading draft:', e);
      }

      if (cancelled) return;

      const coords = await resolveDeliveryLocationBackground();
      if (!cancelled && coords) setLocation(coords);
    };

    init();
    return () => {
      cancelled = true;
    };
  }, [DRAFT_KEY]);

  // Save draft when data changes
  useEffect(() => {
    const saveDraft = async () => {
      if (photos.length > 0 || location) {
        try {
          await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ photos, location }));
        } catch (e) {
          console.error('Error saving draft:', e);
        }
      }
    };
    saveDraft();
  }, [photos, location, DRAFT_KEY]);

  useEffect(() => {
    if (showCamera) setCameraReady(false);
  }, [showCamera]);

  const handleTakePhoto = async () => {
    if (!cameraRef.current || takingPhotoRef.current || !cameraReady) return;
    takingPhotoRef.current = true;
    setIsTakingPhoto(true);
    try {
      const pic = await cameraRef.current.takePictureAsync({
        quality: 0.65,
      });
      if (pic?.uri) {
        const compressedUri = await prepareDeliveryPhoto(pic.uri);
        setPhotos((prev) => (prev.includes(compressedUri) ? prev : [...prev, compressedUri]));
        setShowCamera(false);
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch (e) {
      console.error('takePictureAsync failed:', e);
      alert('Error taking photo. Wait for the camera preview, then try again.');
    } finally {
      takingPhotoRef.current = false;
      setIsTakingPhoto(false);
    }
  };

  const removePhoto = (index: number) => {
    setPhotos((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (next.length === 0) setShowCamera(true);
      return next;
    });
  };

  const handleSave = async () => {
    if (savingRef.current || photos.length === 0) {
      if (photos.length === 0) {
        alert('Please take at least one delivery photo.');
      }
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    try {
      if (parcelIds.length === 0) {
        alert('No packages in this stop. Scan packages first, then take proof photos.');
        return;
      }

      const coords = await resolveDeliveryLocationForSave(location);

      await createStopWithPhotos(
        parcelIds,
        coords
          ? {
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracy: coords.accuracy || 0,
            }
          : null,
        photos,
      );

      await AsyncStorage.removeItem(DRAFT_KEY);

      invalidateLocalParcelQueries(queryClient);
      queryClient.invalidateQueries({ queryKey: packageKeys.all });
      queryClient.invalidateQueries({ queryKey: localDeliveryKeys.all });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(console.error);
      router.replace('/delivery');
      requestDeliverySync(true);
    } catch (e) {
      console.error('[proof] save failed:', e);
      const message = e instanceof Error ? e.message : 'Error saving proof';
      alert(message);
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  if (!permission) {
    return <View style={styles.container} />;
  }

  if (!permission.granted) {
    return (
      <View style={[styles.permWrap, { paddingTop: insets.top + 24 }]}>
        <StatusBar barStyle={chrome.statusBarStyle} />
        <View style={styles.permContent}>
          <Ionicons name="camera-outline" size={48} color={Colors.primary} />
          <Text style={styles.permTitle}>Camera access required</Text>
          <Text style={styles.permSub}>Allow camera access to capture delivery proof photos.</Text>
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
      
      {showCamera ? (
        <View style={{ flex: 1 }}>
          <CameraView
            ref={cameraRef}
            style={styles.camera}
            facing="back"
            mode="picture"
            onCameraReady={() => setCameraReady(true)}
            onMountError={({ message }) => {
              console.error('Camera mount error:', message);
              alert(`Camera error: ${message}`);
            }}
          />

          <View style={styles.cameraOverlay} pointerEvents="none">
             <View style={styles.cameraFrame} />
             <Text style={styles.cameraHint}>Capture proof for {parcelIds.length} packages</Text>
          </View>

          <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
            <TouchableOpacity 
              style={styles.backBtn} 
              onPress={() => {
                if (photos.length > 0) setShowCamera(false);
                else if (router.canGoBack()) router.back();
                else router.replace('/delivery');
              }}
            >
              <Ionicons name="arrow-back" size={24} color={chrome.chromeFg} />
            </TouchableOpacity>
            <Text style={styles.title}>Take Photo {photos.length + 1}</Text>
            <View style={{ width: 44 }}>
               {photos.length > 0 && (
                 <TouchableOpacity style={styles.counter} onPress={() => setShowCamera(false)}>
                   <Text style={styles.counterText}>{photos.length}</Text>
                 </TouchableOpacity>
               )}
            </View>
          </View>

          <TouchableOpacity 
            style={[
              styles.shutterBtn,
              { bottom: insets.bottom + 40 },
              (!cameraReady || isTakingPhoto) && { opacity: 0.5 },
            ]} 
            onPress={handleTakePhoto}
            disabled={isTakingPhoto || !cameraReady}
          >
            {isTakingPhoto ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <View style={styles.shutterInner} />
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.previewContainer}>
          <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
            <TouchableOpacity
              style={[styles.previewBackBtn, { backgroundColor: Colors.card, borderColor: Colors.cardBorder }]}
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace('/delivery');
              }}
            >
              <Ionicons name="arrow-back" size={24} color={Colors.textPrimary} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: Colors.textPrimary }]}>Review Stop Proof</Text>
            <View style={{ width: 44 }} />
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              styles.previewScroll,
              { paddingTop: insets.top + 70, paddingBottom: insets.bottom + 160 },
            ]}
          >
            <View style={styles.photoGrid}>
              {photos.map((p, i) => (
                <View key={i} style={styles.gridThumbWrap}>
                  <Image source={{ uri: p }} style={styles.gridThumb} />
                  <TouchableOpacity style={styles.removePhotoBtn} onPress={() => removePhoto(i)}>
                    <Ionicons name="close" size={16} color="#fff" />
                  </TouchableOpacity>
                </View>
              ))}
              {photos.length < 5 && (
                <TouchableOpacity style={[styles.addMoreBtn, { borderColor: Colors.cardBorder }]} onPress={() => setShowCamera(true)}>
                  <Ionicons name="camera" size={30} color={Colors.textMuted} />
                  <Text style={[styles.addMoreText, { color: Colors.textMuted }]}>Add Photo</Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>

          <View
            style={[
              styles.bottomPanel,
              {
                backgroundColor: Colors.card,
                borderTopColor: Colors.cardBorder,
                paddingBottom: insets.bottom + 20,
              },
            ]}
          >
            <View style={styles.infoRow}>
              <Ionicons name="cube" size={20} color={Colors.textSecondary} />
              <Text style={[styles.infoText, { color: Colors.textSecondary }]}>
                {parcelIds.length} Packages in this stop
              </Text>
            </View>

            <TouchableOpacity
              style={[
                styles.saveBtn,
                { backgroundColor: Colors.primary },
                photos.length === 0 && { opacity: 0.5 },
              ]}
              onPress={handleSave}
              disabled={isSaving || photos.length === 0}
              activeOpacity={0.85}
            >
              {isSaving ? (
                <ActivityIndicator color={Colors.primaryText} />
              ) : (
                <>
                  <Ionicons name="checkmark-circle" size={20} color={Colors.primaryText} />
                  <Text style={[styles.saveText, { color: Colors.primaryText }]}>Complete Delivery Stop</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

function makeStyles(
  Colors: AppColors,
  chrome: ReturnType<typeof useScannerChrome>,
) {
  return StyleSheet.create({
  container: { flex: 1, backgroundColor: chrome.containerBg },
  permWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, backgroundColor: Colors.bg },
  permContent: { alignItems: 'center', gap: 12 },
  permTitle: { color: Colors.textPrimary, fontSize: 20, fontWeight: '800', marginTop: 8 },
  permSub: { color: Colors.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  permBtn: { marginTop: 12, backgroundColor: Colors.primary, paddingHorizontal: 24, paddingVertical: 14, borderRadius: Radius.control },
  permBtnText: { color: Colors.primaryText, fontSize: 15, fontWeight: '700' },
  camera: { flex: 1 },
  cameraOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.3)' },
  cameraFrame: { width: '80%', aspectRatio: 3/4, borderWidth: 2, borderColor: 'rgba(255,255,255,0.5)', borderRadius: 20, borderStyle: 'dashed' },
  cameraHint: { color: '#fff', marginTop: 20, fontSize: 14, fontWeight: '600', textAlign: 'center', paddingHorizontal: 40 },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, zIndex: 10 },
  backBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: chrome.iconBtnBg, alignItems: 'center', justifyContent: 'center' },
  counter: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  counterText: { color: '#000', fontSize: 14, fontWeight: '700' },
  title: { color: chrome.chromeFg, fontSize: 18, fontWeight: '800' },
  shutterBtn: { position: 'absolute', alignSelf: 'center', width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#fff' },
  previewContainer: { flex: 1, backgroundColor: Colors.bg },
  previewBackBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewScroll: { paddingHorizontal: 20 },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  gridThumbWrap: { width: '31%', aspectRatio: 1, borderRadius: Radius.xl, overflow: 'hidden' },
  gridThumb: { width: '100%', height: '100%' },
  removePhotoBtn: { position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(239, 68, 68, 0.8)', alignItems: 'center', justifyContent: 'center' },
  addMoreBtn: { width: '31%', aspectRatio: 1, borderRadius: Radius.xl, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 4 },
  addMoreText: { fontSize: 10, fontWeight: '700' },
  bottomPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 20,
    paddingTop: 16,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    borderTopWidth: 1,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  infoText: { fontSize: 15, fontWeight: '600' },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
    borderRadius: Radius.control,
  },
  saveText: { fontSize: 16, fontWeight: '700' },
});
}
