import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { Radius } from '../../constants/theme';
import { useApp } from '../../context/AppContext';

interface SectionHeaderProps {
  title: string;
  count?: number;
  countBackgroundColor?: string;
  countTextColor?: string;
  actionLabel?: string;
  onActionPress?: () => void;
  rightElement?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Pixel-identical shared Section Header (`Title` + optional `Count Pill` + `"Tất cả ›"` link).
 */
export function SectionHeader({
  title,
  count,
  countBackgroundColor,
  countTextColor,
  actionLabel,
  onActionPress,
  rightElement,
  style,
}: SectionHeaderProps) {
  const { theme } = useApp();

  return (
    <View style={[styles.header, style]}>
      <View style={styles.titleRow}>
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[styles.title, { color: theme.onSurface }]}
        >
          {title}
        </Text>
        {typeof count === 'number' && (
          <View
            style={[
              styles.countPill,
              {
                backgroundColor:
                  countBackgroundColor ?? theme.secondaryFixed,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.countPillText,
                { color: countTextColor ?? theme.onSecondaryFixed },
              ]}
            >
              {count}
            </Text>
          </View>
        )}
      </View>

      {rightElement ? (
        rightElement
      ) : actionLabel && onActionPress ? (
        <Pressable onPress={onActionPress} style={styles.link}>
          <Text
            numberOfLines={1}
            style={[styles.linkText, { color: theme.primary }]}
          >
            {actionLabel}
          </Text>
          <ChevronRight size={15} color={theme.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  titleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '800',
  },
  countPill: {
    flexShrink: 0,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.pill,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  linkText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
});
