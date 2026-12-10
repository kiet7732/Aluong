import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AiCreateSheet } from '../components/AiCreateSheet';
import { AppNotification } from '../components/AppNotification';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { JobDetailSheet } from '../components/JobDetailSheet';
import { LoadingOverlay } from '../components/LoadingOverlay';
import { SettingsModal } from '../components/SettingsModal';
import { AppProvider, useApp } from '../context/AppContext';
import { NotificationProvider } from '../context/NotificationContext';

// Complete any pending native OAuth redirect session immediately on root mount
WebBrowser.maybeCompleteAuthSession();

// Keep the native splash screen visible until SQLite, Theme, and Auth finish initializing
void SplashScreen.preventAutoHideAsync().catch(() => {});

function AppShell() {
  const { theme, isLoading, isAuthReady, user, authMode, isDemoMode } = useApp();
  const segments = useSegments();
  const router = useRouter();

  const isBooting = isLoading || !isAuthReady;

  useEffect(() => {
    if (!isBooting) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [isBooting]);

  // Zero-flicker session gate: remembers Gmail session & LOCAL mode, NEVER persists Demo Mode
  useEffect(() => {
    if (isBooting) return;

    const onLoginRoute = segments[0] === 'login';
    const hasAccess = Boolean(user) || authMode === 'LOCAL' || isDemoMode;

    if (!hasAccess && !onLoginRoute) {
      router.replace('/login');
    } else if (hasAccess && onLoginRoute) {
      router.replace('/(tabs)');
    }
  }, [isBooting, user, authMode, isDemoMode, segments, router]);

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="login" />
        <Stack.Screen name="jobs-list" />
      </Stack>
      <AiCreateSheet />
      <JobDetailSheet />
      <SettingsModal />
      <LoadingOverlay visible={isBooting} message="Đang tải dữ liệu..." />
      <AppNotification />
    </>
  );
}

export default function RootLayout() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <NotificationProvider>
          <AppProvider>
            <AppShell />
          </AppProvider>
        </NotificationProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}
