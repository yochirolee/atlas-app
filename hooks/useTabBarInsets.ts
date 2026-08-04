import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Visual height of tab icons + label (excluding system inset). */
const TAB_BAR_BODY_HEIGHT = 56;

/**
 * Bottom padding for content above the tab bar (lists, scroll views).
 */
export function useTabBarScrollPadding(extra = 16): number {
  const { tabBarHeight } = useTabBarInsets();
  return tabBarHeight + extra;
}

export function useTabBarInsets(): {
  bottomInset: number;
  tabBarHeight: number;
} {
  const insets = useSafeAreaInsets();
  // Android gesture/nav bar: insets.bottom can be 0 on some devices — use a minimum.
  const bottomInset = Math.max(
    insets.bottom,
    Platform.OS === 'android' ? 12 : 0,
  );
  const tabBarHeight = TAB_BAR_BODY_HEIGHT + bottomInset;
  return { bottomInset, tabBarHeight };
}
