import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { Radius } from '../../constants/theme';
import { useApp } from '../../context/AppContext';

interface EmptyStateProps {
  message: string;
  actionLabel?: string;
  onActionPress?: () => void;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

/**
 * Pixel-identical shared Empty State card for lists across Home, Calendar, Stats & JobsList.
 */
export function EmptyState({
  message,
  actionLabel,
  onActionPress,
  style,
  textStyle,
}: EmptyStateProps) {
  const { theme } = useApp();

  return (
    <View
      style={[
        styles.box,
        { backgroundColor: theme.surfaceContainerLowest },
        style,
      ]}
    >
      <Text
        style={[
          styles.text,
          { color: theme.onSurfaceVariant },
          textStyle,
        ]}
      >
        {message}
      </Text>

      {actionLabel && onActionPress && (
        <Pressable
          onPress={onActionPress}
          style={[
            styles.actionBtn,
            { backgroundColor: theme.primaryContainer },
          ]}
        >
          <Text style={[styles.actionText, { color: theme.onPrimary }]}>
            {actionLabel}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    gap: 10,
  },
  text: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  actionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
  },
  actionText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
