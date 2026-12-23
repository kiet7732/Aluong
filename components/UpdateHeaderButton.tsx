import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { ArrowDownToLine } from 'lucide-react-native';
import { useApp } from '../context/AppContext';
import { useNotification } from '../context/NotificationContext';

interface UpdateHeaderButtonProps {
  /** Matches the adjacent settings gear button size on each screen */
  size?: number;
}

export function UpdateHeaderButton({ size = 40 }: UpdateHeaderButtonProps) {
  const { theme, hasUpdateAvailable, isUpdatingApp, applyAppUpdate } = useApp();
  const { showConfirm } = useNotification();

  if (!hasUpdateAvailable) {
    return null;
  }

  const iconSize = size >= 42 ? 20 : size >= 38 ? 18 : 16;

  const handlePress = () => {
    if (isUpdatingApp) return;
    showConfirm({
      title: 'Có bản cập nhật mới',
      message:
        'Tải bản cập nhật và khởi động lại ứng dụng ngay? Toàn bộ dữ liệu lịch làm việc và lương của bạn được giữ nguyên 100%.',
      confirmText: 'Cập nhật ngay',
      cancelText: 'Để sau',
      onConfirm: () => {
        void applyAppUpdate();
      },
    });
  };

  return (
    <Pressable
      accessibilityLabel="Cập nhật ứng dụng"
      disabled={isUpdatingApp}
      onPress={handlePress}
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
});
