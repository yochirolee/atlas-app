import type { NetInfoState } from '@react-native-community/netinfo';

/**
 * Whether the device can attempt API sync.
 * NetInfo `isInternetReachable` is often false on cellular (2G/3G/4G) while HTTP works.
 */
export function isNetworkOnline(state: NetInfoState): boolean {
  if (state.isConnected !== true) return false;
  if (state.isInternetReachable === true) return true;

  if (state.isInternetReachable === false) {
    // WiFi/Ethernet reachability probe failed — likely captive portal or no upstream.
    if (state.type === 'wifi' || state.type === 'ethernet') {
      return false;
    }
    // Cellular and other links: probe is unreliable; trust isConnected.
    return true;
  }

  // Reachability unknown — connected is enough; sync retries handle real outages.
  return true;
}
