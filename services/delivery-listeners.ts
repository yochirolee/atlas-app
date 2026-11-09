import { AppState, AppStateStatus } from 'react-native';
import {
  startGlobalAutoSync,
  stopGlobalAutoSync,
  requestDeliverySync,
  subscribeSyncComplete,
} from './delivery-sync';
import { useAppStore } from '../stores/app-store';

const FOREGROUND_SYNC_INTERVAL_MS = 5 * 60 * 1000;

let currentAppState: AppStateStatus = (AppState.currentState ?? 'active') as AppStateStatus;
let isInitialized = false;
let foregroundInterval: ReturnType<typeof setInterval> | null = null;
let appStateSubscription: { remove: () => void } | null = null;
let unsubHydration: (() => void) | null = null;
let unsubSession: (() => void) | null = null;

function startForegroundInterval(): void {
  if (foregroundInterval) return;
  foregroundInterval = setInterval(() => {
    if (currentAppState === 'active') {
      requestDeliverySync();
    }
  }, FOREGROUND_SYNC_INTERVAL_MS);
}

function stopForegroundInterval(): void {
  if (!foregroundInterval) return;
  clearInterval(foregroundInterval);
  foregroundInterval = null;
}

function subscribeAuthAndHydration(): void {
  unsubHydration = useAppStore.persist.onFinishHydration(() => {
    console.log('[delivery-listeners] Store hydrated — scheduling sync');
    requestDeliverySync(true);
  });

  unsubSession = useAppStore.subscribe((state, prevState) => {
    if (state.session?.token && !prevState.session?.token) {
      console.log('[delivery-listeners] Session token ready — scheduling sync');
      requestDeliverySync(true);
    }
  });
}

function unsubscribeAuthAndHydration(): void {
  unsubHydration?.();
  unsubHydration = null;
  unsubSession?.();
  unsubSession = null;
}

/**
 * Initialize delivery auto-sync: connectivity changes, foreground resume,
 * periodic retry while app is open, auth hydration, and best-effort sync before background.
 */
export function initDeliveryListeners(): () => void {
  if (isInitialized) {
    return () => {};
  }
  isInitialized = true;

  subscribeAuthAndHydration();
  startGlobalAutoSync();
  startForegroundInterval();

  appStateSubscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
    const wasBackground = currentAppState.match(/inactive|background/);
    const isNowActive = nextAppState === 'active';
    const isGoingBackground = nextAppState.match(/inactive|background/);

    if (wasBackground && isNowActive) {
      console.log('[delivery-listeners] App foreground — auto-sync');
      requestDeliverySync(true);
    }

    if (isGoingBackground && currentAppState === 'active') {
      console.log('[delivery-listeners] App background — best-effort sync');
      requestDeliverySync(true);
    }

    currentAppState = nextAppState;
  });

  if (useAppStore.persist.hasHydrated()) {
    requestDeliverySync(true);
  }

  return () => {
    appStateSubscription?.remove();
    appStateSubscription = null;
    unsubscribeAuthAndHydration();
    stopForegroundInterval();
    stopGlobalAutoSync();
    isInitialized = false;
  };
}

export { subscribeSyncComplete, requestDeliverySync };
