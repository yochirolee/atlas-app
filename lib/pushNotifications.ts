import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import AsyncStorage from "@react-native-async-storage/async-storage";
import api from "@/services/api";

const PUSH_TOKEN_STORAGE_KEY = "push-token";
const ANDROID_CHANNEL_ID = "dispatches";

/** Payload contract shared with the backend (see plans/020-push-notifications-api.md). */
export const PUSH_EVENT_TYPES = {
   DISPATCH_RECEIVED: "dispatch_received",
} as const;

export interface DispatchReceivedPayload {
   type: typeof PUSH_EVENT_TYPES.DISPATCH_RECEIVED;
   dispatch_id: number;
}

export type PushPayload = DispatchReceivedPayload;

Notifications.setNotificationHandler({
   handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
   }),
});

function isPushSupported(): boolean {
   if (!Device.isDevice) return false;
   // Expo Go on Android dropped remote push (SDK 53+); use an EAS build instead.
   const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
   return !(inExpoGo && Platform.OS === "android");
}

async function ensureAndroidChannel(): Promise<void> {
   if (Platform.OS !== "android") return;
   await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: "Dispatches",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
   });
}

async function requestPermission(): Promise<boolean> {
   const current = await Notifications.getPermissionsAsync();
   if (current.granted) return true;
   if (!current.canAskAgain) return false;
   const next = await Notifications.requestPermissionsAsync();
   return next.granted;
}

/**
 * Ask for permission, fetch the Expo push token and register it with the backend.
 * Never throws: push is best-effort and must not block login or app start.
 */
export async function registerForPushNotifications(): Promise<string | null> {
   if (!isPushSupported()) return null;

   try {
      await ensureAndroidChannel();
      if (!(await requestPermission())) return null;

      const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
      const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });

      await api.pushTokens.register({
         token,
         platform: Platform.OS === "ios" ? "ios" : "android",
         device_name: Device.deviceName,
         app_version: Constants.expoConfig?.version ?? null,
      });
      await AsyncStorage.setItem(PUSH_TOKEN_STORAGE_KEY, token);
      return token;
   } catch (error) {
      console.warn("[push] registration failed", error);
      return null;
   }
}

/** Detach this device from the user on logout so they stop receiving pushes. */
export async function unregisterPushNotifications(): Promise<void> {
   const token = await AsyncStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
   if (!token) return;
   await AsyncStorage.removeItem(PUSH_TOKEN_STORAGE_KEY);
   try {
      await api.pushTokens.unregister(token);
   } catch (error) {
      console.warn("[push] unregister failed", error);
   }
}

function parsePayload(data: unknown): PushPayload | null {
   if (typeof data !== "object" || data === null) return null;
   const record = data as Record<string, unknown>;
   if (record.type === PUSH_EVENT_TYPES.DISPATCH_RECEIVED) {
      const id = Number(record.dispatch_id);
      return Number.isFinite(id) && id > 0 ? { type: PUSH_EVENT_TYPES.DISPATCH_RECEIVED, dispatch_id: id } : null;
   }
   return null;
}

export interface PushRoute {
   pathname: string;
   params: Record<string, string>;
}

/** Screen for a notification payload; null when it has nowhere to go (e.g. test pushes). */
export function routeForPushData(data: unknown): PushRoute | null {
   const payload = parsePayload(data);
   if (!payload) return null;
   switch (payload.type) {
      case PUSH_EVENT_TYPES.DISPATCH_RECEIVED:
         return { pathname: "/dispatches/details", params: { id: String(payload.dispatch_id) } };
   }
}

/** Route a tapped notification to its screen. */
export function resolvePushRoute(response: Notifications.NotificationResponse): PushRoute | null {
   return routeForPushData(response.notification.request.content.data);
}
