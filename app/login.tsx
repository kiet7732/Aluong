import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  Cloud,
  FlaskConical,
  HardDrive,
  ShieldCheck,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HopeAmbientBackground } from '../components/HopeAmbientBackground';
import { useApp } from '../context/AppContext';
import { useNotification } from '../context/NotificationContext';
import { isAuthCancelledError } from '../services/firebase';

const APP_LOGO = require('../assets/images/splash-icon.png');

export default function LoginScreen() {
  const {
    theme,
    isCloudConfigured,
    enterLocalMode,
    enterDemoMode,
    signInGoogle,
  } = useApp();
  const { showNotification } = useNotification();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const [busy, setBusy] = useState(false);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    try {
      await signInGoogle();
      showNotification({
        type: 'success',
        title: 'Đăng nhập Google thành công',
        message: 'Lịch làm việc & lương đã sẵn sàng mã hóa E2EE và sao lưu đám mây.',
      });
      router.replace('/(tabs)');
    } catch (err) {
      // Handle user cancellation silently without showing a red error toast
      if (isAuthCancelledError(err)) return;
      showNotification({
        type: isCloudConfigured ? 'error' : 'warning',
        title: isCloudConfigured
          ? 'Không thể đăng nhập Google'
          : 'Chưa cấu hình Firebase',
        message:
          err instanceof Error
            ? err.message
            : 'Vui lòng thử lại hoặc chọn "Dùng cục bộ".',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleContinueLocal = async () => {
    await enterLocalMode();
    showNotification({
      type: 'info',
      title: 'Đang dùng chế độ cục bộ',
      message:
        'Dữ liệu được lưu tức thì trên thiết bị. Bạn có thể đăng nhập Google bất kỳ lúc nào trong Cài đặt.',
    });
    router.replace('/(tabs)');
  };

  const handleEnterDemo = () => {
    enterDemoMode();
    showNotification({
      type: 'info',
      title: 'Đang xem Tài khoản Demo',
      message:
        'Đã nạp sẵn 12 lịch làm việc & biểu đồ thu nhập mẫu. Phiên Demo sẽ không ghi nhớ đăng nhập khi đóng app.',
      durationMs: 4500,
    });
    router.replace('/(tabs)');
  };

  return (
    <LinearGradient
      colors={
        theme.isDark
          ? [theme.surface, theme.surfaceContainerLow, theme.surfaceContainer]
          : ['#FAF9F6', theme.surface, theme.surfaceContainerLow]
      }
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.flex}
    >
      <HopeAmbientBackground />
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 28, 48),
            paddingBottom: Math.max(insets.bottom + 24, 36),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Brand Header with Custom Money-Gun Logo */}
        <View style={styles.brandBlock}>
          <View
            style={[
              styles.logoBox,
              {
                backgroundColor: theme.surfaceContainerLowest,
                borderColor: theme.primaryFixed,
                shadowColor: theme.shadowColor,
              },
            ]}
          >
            <Image
              source={APP_LOGO}
              style={styles.logoImg}
              contentFit="contain"
            />
          </View>

          <Text style={[styles.appTitle, { color: theme.onSurface }]}>
            NextStep
          </Text>
          <Text
            style={[styles.appSubtitle, { color: theme.onSurfaceVariant }]}
          >
            Quản lý lịch làm & lương
          </Text>
        </View>

        {/* Liquid Glass Auth Card (Minimal & Concise) */}
        <View style={[styles.cardShadow, { shadowColor: theme.shadowColor }]}>
          <BlurView
            intensity={Platform.OS === 'ios' ? 70 : 92}
            tint={theme.isDark ? 'dark' : 'light'}
            style={[
              styles.cardGlass,
              {
                backgroundColor: theme.glassBackground,
                borderColor: theme.glassBorder,
              },
            ]}
          >
            {/* Primary Button: Google Sign-In */}
            <Pressable
              disabled={busy}
              onPress={() => void handleGoogleSignIn()}
              style={({ pressed }) => [pressed && { opacity: 0.92 }]}
            >
              <LinearGradient
                colors={theme.buttonGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.gmailBtn}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={theme.onPrimary} />
                ) : (
                  <>
                    <Cloud
                      size={18}
                      color={theme.onPrimary}
                      strokeWidth={2.4}
                    />
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.gmailBtnText,
                        { color: theme.onPrimary },
                      ]}
                    >
                      Đăng nhập bằng Google
                    </Text>
                  </>
                )}
              </LinearGradient>
            </Pressable>

            {/* Secondary Button: Local Offline Mode */}
            <Pressable
              disabled={busy}
              onPress={() => void handleContinueLocal()}
              style={({ pressed }) => [
                styles.localBtn,
                {
                  backgroundColor: theme.surfaceContainerLowest,
                  borderColor: theme.outlineVariant,
                },
                pressed && { opacity: 0.88 },
              ]}
            >
              <HardDrive size={17} color={theme.primary} strokeWidth={2.2} />
              <Text
                numberOfLines={1}
                style={[styles.localBtnText, { color: theme.onSurface }]}
              >
                Dùng cục bộ
              </Text>
            </Pressable>

            {/* Demo Account Button */}
            <Pressable
              disabled={busy}
              onPress={handleEnterDemo}
              style={({ pressed }) => [
                styles.demoBtn,
                {
                  backgroundColor: theme.primaryFixed,
                  borderColor: theme.primaryContainer,
                  justifyContent: 'center',
                },
                pressed && { opacity: 0.88 },
              ]}
            >
              <FlaskConical size={16} color={theme.primary} strokeWidth={2.3} />
              <Text
                numberOfLines={1}
                style={[styles.demoBtnTitle, { color: theme.primary }]}
              >
                Trải nghiệm Demo
              </Text>
            </Pressable>

            {/* Minimal Trust Note */}
            <View style={[styles.trustRow, { justifyContent: 'center' }]}>
              <ShieldCheck size={13} color={theme.statusPaid} />
              <Text
                numberOfLines={1}
                style={[
                  styles.trustText,
                  { color: theme.onSurfaceVariant, flex: undefined },
                ]}
              >
                Mã hóa E2EE • Dùng được khi offline
              </Text>
            </View>
          </BlurView>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 24,
  },
  brandBlock: {
    alignItems: 'center',
  },
  logoBox: {
    width: 112,
    height: 112,
    borderRadius: 30,
    borderWidth: 1.5,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 10,
  },
  logoImg: {
    width: 86,
    height: 86,
    borderRadius: 20,
  },
  appTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 16,
  },
  appSubtitle: {
    fontSize: 13.5,
    fontWeight: '500',
    marginTop: 4,
  },
  cardShadow: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 28,
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.14,
    shadowRadius: 30,
    elevation: 12,
  },
  cardGlass: {
    borderRadius: 28,
    borderWidth: 1.4,
    padding: 22,
    gap: 13,
    overflow: 'hidden',
  },
  cardHeader: {
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  cardSubtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  gmailBtn: {
    height: 50,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  gmailBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  localBtn: {
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  localBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  demoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  demoBtnTextWrap: {
    flexShrink: 1,
    alignItems: 'flex-start',
  },
  demoBtnTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  demoBtnSub: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 4,
  },
  trustText: {
    fontSize: 11,
    fontWeight: '500',
    flexShrink: 1,
    textAlign: 'center',
  },
});
