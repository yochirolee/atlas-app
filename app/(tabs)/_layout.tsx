import { Tabs, useRootNavigationState } from 'expo-router';
import { Platform, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { useTabBarInsets } from '../../hooks/useTabBarInsets';

export const unstable_settings = {
  initialRouteName: 'index',
};

export default function TabLayout() {
  const rootNavigationState = useRootNavigationState();
  const { Colors } = useTheme();
  const { bottomInset, tabBarHeight } = useTabBarInsets();

  if (!rootNavigationState?.key) return null;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textMuted,
        tabBarStyle: {
          backgroundColor: Colors.tabBar,
          borderTopColor: Colors.tabBarBorder,
          borderTopWidth: StyleSheet.hairlineWidth,
          paddingTop: 8,
          paddingBottom: bottomInset,
          height: tabBarHeight,
          elevation: 0,
          shadowOpacity: 0,
          ...(Platform.OS === 'android' ? { marginBottom: 0 } : {}),
        },
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '600',
          letterSpacing: 0.1,
          marginTop: -2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={22} color={typeof color === 'string' ? color : undefined} />
          ),
        }}
      />

      <Tabs.Screen
        name="scan"
        options={{
          title: 'Scan',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'qr-code' : 'qr-code-outline'} size={22} color={typeof color === 'string' ? color : undefined} />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'file-tray-full' : 'file-tray-full-outline'} size={22} color={typeof color === 'string' ? color : undefined} />
          ),
        }}
      />
    
      <Tabs.Screen
        name="settings"
        options={{
          // SDK 58+: href:null redirects away from the screen. Hide the tab
          // button instead so Home can still navigate to Settings.
          title: 'Settings',
          tabBarButton: () => null,
          tabBarItemStyle: { display: 'none', width: 0, flex: 0 },
        }}
      />
    </Tabs>
  );
}
