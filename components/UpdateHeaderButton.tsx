import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowDownToLine,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { ToastBannerOverlay } from './AppNotification';

interface UpdateHeaderButtonProps {
  /** Matches the adjacent settings gear button size on each screen */
  size?: number;
}

export function UpdateHeaderButton({ size = 40 }: UpdateHeaderButtonProps) {
  const {
    theme,
    hasUpdateAvailable,
    availableUpdateInfo,
    isUpdatingApp,
    applyAppUpdate,
  } = useApp();
  const [modalVisible, setModalVisible] = useState(false);

  if (!hasUpdateAvailable || !availableUpdateInfo) {
    return null;
  }

  const iconSize = size >= 42 ? 20 : size >= 38 ? 18 : 16;

  const handleClose = () => {
    if (isUpdatingApp) return;
    setModalVisible(false);
  };

  const handleConfirmUpdate = () => {
    if (isUpdatingApp) return;
    void applyAppUpdate();
  };

  return (
    <>
      <Pressable
        accessibilityLabel="Cập nhật ứng dụng"
        disabled={isUpdatingApp}
        onPress={() => setModalVisible(true)}
        style={({ pressed }) => [
          styles.btn,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: theme.primaryFixed,
            borderColor: theme.primaryContainer,
            shadowColor: theme.shadowColor,
          },
          pressed && { transform: [{ scale: 0.94 }] },
        ]}
      >
        {isUpdatingApp ? (
          <ActivityIndicator size="small" color={theme.primary} />
        ) : (
          <>
            <ArrowDownToLine
              size={iconSize}
              color={theme.primary}
              strokeWidth={2.3}
            />
            <View
              style={[
                styles.badgeDot,
                {
                  backgroundColor: theme.statusPaid,
                  borderColor: theme.surfaceContainerLowest,
                },
              ]}
            />
          </>
        )}
      </Pressable>

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={handleClose}
      >
        <View
          style={[
            styles.backdrop,
            {
              backgroundColor: theme.isDark
                ? 'rgba(2, 6, 18, 0.78)'
                : 'rgba(15, 23, 42, 0.48)',
            },
          ]}
        >
          <Pressable
            style={styles.backdropDismiss}
            onPress={handleClose}
            disabled={isUpdatingApp}
          />

          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surfaceContainerLowest,
                borderColor: theme.isDark
                  ? 'rgba(148, 163, 184, 0.24)'
                  : theme.outlineVariant,
                shadowColor: theme.shadowColor,
              },
            ]}
          >
            {/* Header */}
            <View style={styles.headerRow}>
              <View style={styles.titleGroup}>
                <View
                  style={[
                    styles.headerIconBox,
                    { backgroundColor: theme.primaryFixed },
                  ]}
                >
                  <Sparkles size={18} color={theme.primary} strokeWidth={2.3} />
                </View>
                <View style={styles.titleTextWrap}>
                  <Text style={[styles.title, { color: theme.onSurface }]}>
                    Có bản cập nhật mới
                  </Text>
                  {(availableUpdateInfo.version ||
                    availableUpdateInfo.createdAt) && (
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.metaText,
                        { color: theme.onSurfaceVariant },
                      ]}
                    >
                      {[
                        availableUpdateInfo.version
                          ? `v${availableUpdateInfo.version}`
                          : null,
                        availableUpdateInfo.createdAt ?? null,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </Text>
                  )}
                </View>
              </View>

              <Pressable
                accessibilityLabel="Đóng"
                disabled={isUpdatingApp}
                onPress={handleClose}
                style={({ pressed }) => [
                  styles.closeBtn,
                  { backgroundColor: theme.surfaceContainerLow },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <X size={16} color={theme.onSurfaceVariant} />
              </Pressable>
            </View>

            {/* Changelog / Short Description Box */}
            <View
              style={[
                styles.notesBox,
                {
                  backgroundColor: theme.surfaceContainerLow,
                  borderColor: theme.outlineVariant,
                },
              ]}
            >
              <Text
                style={[styles.notesLabel, { color: theme.onSurfaceVariant }]}
              >
                NỘI DUNG THAY ĐỔI
              </Text>
              <ScrollView
                style={styles.notesScroll}
                showsVerticalScrollIndicator={false}
              >
                <Text style={[styles.notesText, { color: theme.onSurface }]}>
                  {availableUpdateInfo.notes}
                </Text>
              </ScrollView>
            </View>

            {/* Reassurance */}
            <View style={styles.trustRow}>
              <ShieldCheck size={14} color={theme.statusPaid} />
              <Text
                style={[styles.trustText, { color: theme.onSurfaceVariant }]}
              >
                Dữ liệu lịch làm việc & lương được giữ nguyên 100%.
              </Text>
            </View>

            {/* Footer Action Buttons */}
            <View style={styles.actionsRow}>
              <Pressable
                disabled={isUpdatingApp}
                onPress={handleClose}
                style={({ pressed }) => [
                  styles.cancelBtn,
                  {
                    backgroundColor: theme.surfaceContainerLow,
                    borderColor: theme.outlineVariant,
                    opacity: isUpdatingApp ? 0.5 : pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                  style={[
                    styles.cancelBtnText,
                    { color: theme.onSurfaceVariant },
                  ]}
                >
                  Để sau
                </Text>
              </Pressable>

              <Pressable
                disabled={isUpdatingApp}
                onPress={handleConfirmUpdate}
                style={({ pressed }) => [
                  styles.confirmWrap,
                  pressed && !isUpdatingApp && { opacity: 0.9 },
                ]}
              >
                <LinearGradient
                  colors={theme.buttonGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.confirmBtn}
                >
                  {isUpdatingApp ? (
                    <>
                      <ActivityIndicator size="small" color={theme.onPrimary} />
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.82}
                        style={[
                          styles.confirmBtnText,
                          { color: theme.onPrimary },
                        ]}
                      >
                        Đang tải...
                      </Text>
                    </>
                  ) : (
                    <>
                      <ArrowDownToLine
                        size={16}
                        color={theme.onPrimary}
                        strokeWidth={2.4}
                      />
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.82}
                        style={[
                          styles.confirmBtnText,
                          { color: theme.onPrimary },
                        ]}
                      >
                        Xác nhận cập nhật
                      </Text>
                    </>
                  )}
                </LinearGradient>
              </Pressable>
            </View>
          </View>
        </View>
        <ToastBannerOverlay />
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.2,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  badgeDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  backdropDismiss: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    borderWidth: 1.2,
    padding: 18,
    gap: 14,
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  metaText: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 2,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notesBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 6,
  },
  notesLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  notesScroll: {
    maxHeight: 150,
  },
  notesText: {
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: '500',
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  trustText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '500',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  cancelBtn: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  confirmWrap: {
    flex: 1,
  },
  confirmBtn: {
    height: 44,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 14,
  },
  confirmBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
  },
});
