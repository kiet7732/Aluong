import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import {
  NotificationType,
  useNotification,
} from '../context/NotificationContext';

/**
 * Non-blocking floating toast banner. Rendered both at root (when no sheet modal is open)
 * and inside active sheet modals via `<ModalToastHost />` so toasts are ALWAYS visible
 * above Android native `<Modal>` windows without blocking touches.
 */
export function ToastBannerOverlay() {
  const { theme } = useApp();
  const { notification, dismissNotification } = useNotification();
  const insets = useSafeAreaInsets();

  const slideAnim = useRef(new Animated.Value(-12)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const swipeX = useRef(new Animated.Value(0)).current;
  const dismissRef = useRef(dismissNotification);
  dismissRef.current = dismissNotification;
  const activeNotifIdRef = useRef<number | null>(null);
  activeNotifIdRef.current = notification?.id ?? null;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_, g) => {
          swipeX.setValue(g.dx);
        },
        onPanResponderRelease: (_, g) => {
          const shouldDismiss =
            Math.abs(g.dx) > 70 || Math.abs(g.vx) > 0.65;
          if (shouldDismiss) {
            const swipedId = activeNotifIdRef.current;
            const targetX = g.dx >= 0 ? 420 : -420;
            Animated.timing(swipeX, {
              toValue: targetX,
              duration: 160,
              useNativeDriver: true,
            }).start(({ finished }) => {
              if (finished && activeNotifIdRef.current === swipedId) {
                dismissRef.current();
              }
            });
          } else {
            Animated.spring(swipeX, {
              toValue: 0,
              useNativeDriver: true,
              damping: 22,
              stiffness: 320,
              mass: 0.7,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(swipeX, {
            toValue: 0,
            useNativeDriver: true,
            damping: 22,
            stiffness: 320,
            mass: 0.7,
          }).start();
        },
      }),
    [swipeX]
  );

  useEffect(() => {
    if (notification) {
      swipeX.stopAnimation();
      swipeX.setValue(0);
      slideAnim.setValue(-12);
      opacityAnim.setValue(0.2);
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          useNativeDriver: true,
          damping: 26,
          stiffness: 380,
          mass: 0.7,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 110,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [notification?.id, slideAnim, opacityAnim, swipeX]);

  if (!notification) return null;

  const swipeOpacity = swipeX.interpolate({
    inputRange: [-220, 0, 220],
    outputRange: [0.12, 1, 0.12],
    extrapolate: 'clamp',
  });
  const combinedOpacity = Animated.multiply(opacityAnim, swipeOpacity);

  const visuals =
    notification.type === 'success'
      ? { accent: theme.statusPaid, bg: theme.statusPaidBg, Icon: CheckCircle2 }
      : notification.type === 'warning'
        ? {
            accent: theme.statusUnpaid,
            bg: theme.statusUnpaidBg,
            Icon: AlertTriangle,
          }
        : notification.type === 'error'
          ? { accent: theme.danger, bg: theme.dangerBg, Icon: XCircle }
          : {
              accent: theme.primaryContainer,
              bg: theme.primaryFixed,
              Icon: Info,
            };

  const { accent, bg, Icon } = visuals;
  const toastSurfaceStyle = [
    styles.toastGlass,
    {
      backgroundColor: theme.isDark
        ? Platform.OS === 'android'
          ? '#1A1A23'
          : 'rgba(24, 24, 32, 0.96)'
        : Platform.OS === 'android'
          ? '#FFFFFF'
          : theme.glassBackground,
      borderColor: accent,
    },
  ];

  const toastInner = (
    <>
      <View style={[styles.iconBox, { backgroundColor: bg }]}>
        <Icon size={18} color={accent} strokeWidth={2.4} />
      </View>

      <View style={styles.toastTextCol}>
        <Text
          numberOfLines={1}
          style={[
            styles.toastTitle,
            { color: theme.isDark ? '#FFFFFF' : theme.onSurface },
          ]}
        >
          {notification.title}
        </Text>
        {Boolean(notification.message) && (
          <Text
            numberOfLines={3}
            style={[
              styles.toastMessage,
              {
                color: theme.isDark ? '#CBD5E1' : theme.onSurfaceVariant,
              },
            ]}
          >
            {notification.message}
          </Text>
        )}
      </View>

      <Pressable
        accessibilityLabel="Đóng thông báo"
        onPress={dismissNotification}
        hitSlop={8}
        style={styles.toastCloseBtn}
      >
        <X size={15} color={theme.isDark ? '#94A3B8' : theme.outline} />
      </Pressable>
    </>
  );

  return (
    <View pointerEvents="box-none" style={styles.toastOverlayRoot}>
      <Animated.View
        pointerEvents="box-none"
        {...panResponder.panHandlers}
        style={[
          styles.toastWrapper,
          {
            top: Math.max(insets.top + 10, 18),
            opacity: combinedOpacity,
            transform: [{ translateY: slideAnim }, { translateX: swipeX }],
          },
        ]}
      >
        <Pressable
          onPress={dismissNotification}
          style={[styles.toastShadow, { shadowColor: accent }]}
        >
          {Platform.OS === 'android' ? (
            <View style={toastSurfaceStyle}>{toastInner}</View>
          ) : (
            <BlurView
              intensity={75}
              tint={theme.isDark ? 'dark' : 'light'}
              style={toastSurfaceStyle}
            >
              {toastInner}
            </BlurView>
          )}
        </Pressable>
      </Animated.View>
    </View>
  );
}

export function AppNotification() {
  const { theme, isAiSheetOpen, selectedJob, isSettingsOpen } = useApp();
  const { confirmDialog, dismissConfirm } = useNotification();
  const [confirmBusy, setConfirmBusy] = useState(false);

  const hasOpenSheetModal =
    isAiSheetOpen || Boolean(selectedJob) || isSettingsOpen;

  const handleConfirmPress = async () => {
    if (!confirmDialog) return;
    setConfirmBusy(true);
    try {
      await confirmDialog.onConfirm();
    } catch {
      // Prevent unhandled promise rejection if callback fails
    } finally {
      setConfirmBusy(false);
      dismissConfirm();
    }
  };

  return (
    <>
      {/* 1. Root Toast Banner (yields to ModalToastHost when a native sheet Modal is open) */}
      {!hasOpenSheetModal && <ToastBannerOverlay />}

      {/* 2. Liquid Glass Confirmation Dialog Modal (Cross-Platform iOS / Android / Web) */}
      <Modal
        visible={Boolean(confirmDialog)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={dismissConfirm}
      >
        <View
          style={[
            styles.confirmOverlay,
            theme.isDark && { backgroundColor: 'rgba(2, 6, 15, 0.74)' },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!confirmBusy) dismissConfirm();
            }}
          />

          {confirmDialog && (
            <View
              style={[
                styles.confirmShadow,
                {
                  shadowColor: confirmDialog.destructive
                    ? theme.danger
                    : theme.shadowColor,
                },
              ]}
            >
              <BlurView
                intensity={Platform.OS === 'ios' ? 75 : 95}
                tint={theme.isDark ? 'dark' : 'light'}
                style={[
                  styles.confirmGlass,
                  {
                    backgroundColor: theme.isDark
                      ? Platform.OS === 'android'
                        ? '#181820'
                        : 'rgba(24, 24, 32, 0.96)'
                      : Platform.OS === 'android'
                        ? '#FFFFFF'
                        : theme.glassBackground,
                    borderColor: theme.glassBorder,
                  },
                ]}
              >
                <View
                  style={[
                    styles.confirmIconCircle,
                    {
                      backgroundColor: confirmDialog.destructive
                        ? theme.dangerBg
                        : theme.primaryFixed,
                    },
                  ]}
                >
                  <AlertTriangle
                    size={22}
                    color={
                      confirmDialog.destructive
                        ? theme.danger
                        : theme.primaryContainer
                    }
                  />
                </View>

                <Text
                  style={[styles.confirmTitle, { color: theme.onSurface }]}
                >
                  {confirmDialog.title}
                </Text>
                <Text
                  style={[
                    styles.confirmMessage,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  {confirmDialog.message}
                </Text>

                <View style={styles.confirmBtnRow}>
                  <Pressable
                    disabled={confirmBusy}
                    onPress={async () => {
                      const cb = confirmDialog.onCancel;
                      dismissConfirm();
                      if (cb) await cb();
                    }}
                    style={[
                      styles.confirmCancelBtn,
                      {
                        backgroundColor: theme.surfaceContainerLowest,
                        borderColor: theme.outlineVariant,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.confirmCancelText,
                        { color: theme.onSurface },
                      ]}
                    >
                      {confirmDialog.cancelText ?? 'Hủy'}
                    </Text>
                  </Pressable>

                  <Pressable
                    disabled={confirmBusy}
                    onPress={() => void handleConfirmPress()}
                    style={[
                      styles.confirmActionBtn,
                      {
                        backgroundColor: confirmDialog.destructive
                          ? theme.danger
                          : theme.primaryContainer,
                      },
                    ]}
                  >
                    {confirmBusy ? (
                      <ActivityIndicator size="small" color={theme.onPrimary} />
                    ) : (
                      <Text
                        style={[
                          styles.confirmActionText,
                          { color: theme.onPrimary },
                        ]}
                      >
                        {confirmDialog.confirmText ?? 'Xác nhận'}
                      </Text>
                    )}
                  </Pressable>
                </View>
              </BlurView>
            </View>
          )}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  toastOverlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 99999,
    elevation: 99999,
  },
  toastWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 99999,
    elevation: 9999,
    alignItems: 'center',
  },
  toastShadow: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 12,
  },
  toastGlass: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 18,
    borderWidth: 1.2,
    overflow: 'hidden',
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastTextCol: {
    flex: 1,
    gap: 1,
  },
  toastTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  toastMessage: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  toastCloseBtn: {
    padding: 4,
  },
  confirmOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  confirmShadow: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 26,
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.22,
    shadowRadius: 28,
    elevation: 16,
  },
  confirmGlass: {
    borderRadius: 26,
    borderWidth: 1.4,
    padding: 20,
    alignItems: 'center',
    overflow: 'hidden',
  },
  confirmIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  confirmTitle: {
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  confirmMessage: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 18,
  },
  confirmBtnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  confirmCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  confirmActionBtn: {
    flex: 1.2,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmActionText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
});
