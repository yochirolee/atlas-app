import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { persist, createJSONStorage } from 'zustand/middleware';

interface Session {
  token: string;
}

interface AppState {
  session: Session | null;
  user: any | null;
  agency: any | null;
  isDarkMode: boolean;
  /** ISO timestamp of the newest notification the user has seen in the inbox. */
  notificationsSeenAt: string | null;
  setNotificationsSeenAt: (value: string) => void;
  setSession: (session: Session | null) => void;
  setUser: (user: any) => void;
  setAgency: (agency: any) => void;
  toggleTheme: () => void;
  logout: () => void;
  clearAll: () => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      session: null,
      user: null,
      agency: null,
      isDarkMode: true,
      notificationsSeenAt: null,
      setNotificationsSeenAt: (value) => set({ notificationsSeenAt: value }),
      setSession: (session) => set({ session }),
      setUser: (user) => set({ user }),
      setAgency: (agency) => set({ agency }),
      toggleTheme: () => set((state) => ({ isDarkMode: !state.isDarkMode })),
      logout: () => set({ session: null, user: null, agency: null }),
      clearAll: () => set({ session: null, user: null, agency: null }),
    }),
    {
      name: 'app-store',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);

