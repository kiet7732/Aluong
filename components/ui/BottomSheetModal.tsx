import React from 'react';
import {
  Animated,
  GestureResponderHandlers,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Radius } from '../../constants/theme';
import { useApp } from '../../context/AppContext';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';

interface BottomSheetModalProps {
  visible: boolean;
  onClose: () => void;
  translateY?: Animated.Value;
  panHandlers?: GestureResponderHandlers;
  maxHeightRatio?: number;
  sheetStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Shared Bottom Sheet Modal container with backdrop, Android-safe KeyboardAvoidingView,
 * 60fps swipe-down drag handle pill, and theme-aware surface styling.
 */
export function BottomSheetModal({
  visible,
  onClose,
  translateY,
  panHandlers,
  maxHeightRatio = 0.9,
  sheetStyle,
  children,
}: BottomSheetModalProps) {
  const { theme } = useApp();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight(visible);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.overlay,
          Platform.OS === 'android' && keyboardHeight > 0
            ? { paddingBottom: keyboardHeight }
            : null,
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <Animated.View
          style={[
            styles.sheet,
            {
              maxHeight:
                Platform.OS === 'android' && keyboardHeight > 0
                  ? Math.max(
                      260,
                      Math.round(windowHeight - keyboardHeight - insets.top - 16)
                    )
                  : Math.round(windowHeight * maxHeightRatio),
              backgroundColor: theme.surfaceContainerLowest,
              transform: translateY ? [{ translateY }] : undefined,
            },
            sheetStyle,
          ]}
        >
          <View {...(panHandlers ?? {})} style={styles.handleWrap}>
            <View
              style={[
                styles.handle,
                { backgroundColor: theme.outlineVariant },
              ]}
            />
          </View>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    borderTopLeftRadius: Radius.xxl,
    borderTopRightRadius: Radius.xxl,
    overflow: 'hidden',
  },
  handleWrap: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: Radius.pill,
  },
});
