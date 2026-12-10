import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Check, Moon, Sun, Sunset, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../context/AppContext';
import { ShiftName } from '../types/job';
import {
  formatClockTime,
  formatShiftDuration,
  inferShiftNameFromHour,
  joinTimeRange,
  parseClockTime,
  splitTimeRange,
} from '../utils/timeFormat';

interface ShiftTimeRangeInputProps {
  value: string;
  onChange: (nextRange: string) => void;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTE_STOPS = [0, 15, 30, 45] as const;
const ITEM_HEIGHT = 40;
const VISIBLE_ITEMS = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ITEMS;
const VERTICAL_PADDING = ITEM_HEIGHT * 2;

const QUICK_PRESETS = [
  { label: 'Sáng 7h-11h30', sh: 7, sm: 0, eh: 11, em: 30 },
  { label: 'Chiều 13h-17h30', sh: 13, sm: 0, eh: 17, em: 30 },
  { label: 'Tối 18h-22h', sh: 18, sm: 0, eh: 22, em: 0 },
  { label: 'Full 8h-17h', sh: 8, sm: 0, eh: 17, em: 0 },
] as const;

function snapMinuteToStop(minute: number): number {
  let nearest: number = MINUTE_STOPS[0];
  let bestDiff = Math.abs(minute - nearest);
  for (const stop of MINUTE_STOPS) {
    const diff = Math.abs(minute - stop);
    if (diff < bestDiff) {
      bestDiff = diff;
      nearest = stop;
    }
  }
  return nearest;
}

interface WheelColumnProps {
  items: readonly number[];
  selectedValue: number;
  label: string;
  onSelect: (val: number) => void;
  resetKey: string;
}

function WheelColumn({
  items,
  selectedValue,
  label,
  onSelect,
  resetKey,
}: WheelColumnProps) {
  const { theme } = useApp();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const isProgrammaticRef = useRef(false);
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  useEffect(() => {
    return () => {
      if (programmaticTimerRef.current) {
        clearTimeout(programmaticTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const idx = Math.max(0, items.indexOf(selectedValue));
    isProgrammaticRef.current = true;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({
        y: idx * ITEM_HEIGHT,
        animated: false,
      });
      if (programmaticTimerRef.current) {
        clearTimeout(programmaticTimerRef.current);
      }
      programmaticTimerRef.current = setTimeout(() => {
        isProgrammaticRef.current = false;
      }, 80);
    }, 20);
    return () => clearTimeout(timer);
    // Re-align when modal opens, preset tapped, or tab switches between start/end
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const commitOffset = (offsetY: number) => {
    if (isProgrammaticRef.current) return;
    const rawIdx = Math.round(offsetY / ITEM_HEIGHT);
    const clampedIdx = Math.min(items.length - 1, Math.max(0, rawIdx));
    const nextVal = items[clampedIdx];
    if (nextVal !== undefined && nextVal !== selectedValue) {
      if (Platform.OS !== 'web') {
        Vibration.vibrate(8);
      }
      onSelect(nextVal);
    }
  };

  const handleScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    commitOffset(e.nativeEvent.contentOffset.y);
  };

  const handleItemPress = (val: number, idx: number) => {
    if (Platform.OS !== 'web') {
      Vibration.vibrate(10);
    }
    isProgrammaticRef.current = true;
    onSelect(val);
    scrollRef.current?.scrollTo({
      y: idx * ITEM_HEIGHT,
      animated: true,
    });
    if (programmaticTimerRef.current) {
      clearTimeout(programmaticTimerRef.current);
    }
    programmaticTimerRef.current = setTimeout(() => {
      isProgrammaticRef.current = false;
    }, 350);
  };

  const wheelBg = theme.surfaceContainerLow;
  const fadeTransparent = /^#[0-9a-f]{6}$/i.test(wheelBg)
    ? `${wheelBg}00`
    : theme.isDark
      ? 'rgba(31, 42, 64, 0)'
      : 'rgba(255, 255, 255, 0)';

  return (
    <View style={styles.wheelColWrap}>
      <Text style={[styles.wheelColLabel, { color: theme.outline }]}>
        {label}
      </Text>
      <View style={styles.wheelViewport}>
        <ScrollView
          ref={scrollRef}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          snapToInterval={ITEM_HEIGHT}
          decelerationRate="fast"
          bounces={false}
          overScrollMode="never"
          contentContainerStyle={{
            paddingVertical: VERTICAL_PADDING,
          }}
          onMomentumScrollEnd={handleScrollEnd}
          onScrollEndDrag={(e) => {
            const vy = e.nativeEvent.velocity?.y ?? 0;
            if (Math.abs(vy) < 0.05) {
              commitOffset(e.nativeEvent.contentOffset.y);
            }
          }}
        >
          {items.map((item, idx) => {
            const isSelected = item === selectedValue;
            return (
              <Pressable
                key={item}
                onPress={() => handleItemPress(item, idx)}
                style={styles.wheelItem}
              >
                <Text
                  style={[
                    styles.wheelItemText,
                    {
                      color: isSelected
                        ? theme.primary
                        : theme.onSurfaceVariant,
                      opacity: isSelected ? 1 : 0.44,
                      fontSize: isSelected ? 22 : 16,
                      fontWeight: isSelected ? '800' : '600',
                    },
                  ]}
                >
                  {String(item).padStart(2, '0')}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Top & Bottom Soft Drum-Wheel Fade Masks */}
        <LinearGradient
          pointerEvents="none"
          colors={[wheelBg, fadeTransparent]}
          style={styles.fadeTop}
        />
        <LinearGradient
          pointerEvents="none"
          colors={[fadeTransparent, wheelBg]}
          style={styles.fadeBottom}
        />
      </View>
    </View>
  );
}

/**
 * Tactile shift time-range selector (`Từ` – `Đến`) backed by a sleek dual-wheel
 * modal picker (Hours 00–23 + Minutes 00 / 15 / 30 / 45), 1-tap presets & live shift badge.
 */
export function ShiftTimeRangeInput({
  value,
  onChange,
}: ShiftTimeRangeInputProps) {
  const { theme } = useApp();
  const insets = useSafeAreaInsets();
  const [startRaw, endRaw] = splitTimeRange(value);

  const [isOpen, setIsOpen] = useState(false);
  const [activeField, setActiveField] = useState<'start' | 'end'>('start');
  const [syncCounter, setSyncCounter] = useState(0);

  const [draftStartHour, setDraftStartHour] = useState(7);
  const [draftStartMin, setDraftStartMin] = useState(0);
  const [draftEndHour, setDraftEndHour] = useState(11);
  const [draftEndMin, setDraftEndMin] = useState(0);

  const openPicker = (target: 'start' | 'end') => {
    const parsedStart = parseClockTime(startRaw, 7, 0);
    const parsedEnd = parseClockTime(endRaw, 11, 0);
    setDraftStartHour(parsedStart.hour);
    setDraftStartMin(snapMinuteToStop(parsedStart.minute));
    setDraftEndHour(parsedEnd.hour);
    setDraftEndMin(snapMinuteToStop(parsedEnd.minute));
    setActiveField(target);
    setSyncCounter((c) => c + 1);
    setIsOpen(true);
  };

  const applyPreset = (sh: number, sm: number, eh: number, em: number) => {
    if (Platform.OS !== 'web') {
      Vibration.vibrate(10);
    }
    setDraftStartHour(sh);
    setDraftStartMin(sm);
    setDraftEndHour(eh);
    setDraftEndMin(em);
    setSyncCounter((c) => c + 1);
  };

  const currentHour = activeField === 'start' ? draftStartHour : draftEndHour;
  const currentMin = activeField === 'start' ? draftStartMin : draftEndMin;

  const handleSelectHour = (h: number) => {
    if (activeField === 'start') {
      setDraftStartHour(h);
    } else {
      setDraftEndHour(h);
    }
  };

  const handleSelectMinute = (m: number) => {
    if (activeField === 'start') {
      setDraftStartMin(m);
    } else {
      setDraftEndMin(m);
    }
  };

  const handleConfirm = () => {
    const startStr = formatClockTime(draftStartHour, draftStartMin);
    const endStr = formatClockTime(draftEndHour, draftEndMin);
    onChange(joinTimeRange(startStr, endStr));
    setIsOpen(false);
  };

  const previewShiftName: ShiftName = inferShiftNameFromHour(draftStartHour);
  const previewDuration = formatShiftDuration(
    draftStartHour,
    draftStartMin,
    draftEndHour,
    draftEndMin
  );

  const shiftBadgeColors =
    previewShiftName === 'Ca Sáng'
      ? {
          bg: theme.statusUnpaidBg,
          fg: theme.statusUnpaid,
          Icon: Sun,
        }
      : previewShiftName === 'Ca Chiều'
        ? {
            bg: theme.primaryFixed,
            fg: theme.primary,
            Icon: Sunset,
          }
        : {
            bg: theme.secondaryFixed,
            fg: theme.secondary,
            Icon: Moon,
          };

  const ShiftIcon = shiftBadgeColors.Icon;

  return (
    <>
      <View style={styles.row}>
        <Pressable
          onPress={() => openPicker('start')}
          style={({ pressed }) => [
            styles.timeBtn,
            {
              backgroundColor: theme.surfaceContainerLowest,
              borderColor:
                isOpen && activeField === 'start'
                  ? theme.primary
                  : theme.outlineVariant,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.timeBtnText,
              { color: startRaw ? theme.onSurface : theme.outline },
            ]}
          >
            {startRaw || '07:00'}
          </Text>
        </Pressable>

        <Text style={[styles.dash, { color: theme.outline }]}>–</Text>

        <Pressable
          onPress={() => openPicker('end')}
          style={({ pressed }) => [
            styles.timeBtn,
            {
              backgroundColor: theme.surfaceContainerLowest,
              borderColor:
                isOpen && activeField === 'end'
                  ? theme.primary
                  : theme.outlineVariant,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[
              styles.timeBtnText,
              { color: endRaw ? theme.onSurface : theme.outline },
            ]}
          >
            {endRaw || '11:00'}
          </Text>
        </Pressable>
      </View>

      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setIsOpen(false)}
      >
        <View
          style={[
            styles.modalOverlay,
            theme.isDark && { backgroundColor: 'rgba(2, 6, 15, 0.74)' },
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setIsOpen(false)}
          />

          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.surfaceContainerLowest,
                borderColor: theme.isDark
                  ? theme.glassBorder
                  : theme.outlineVariant,
                paddingBottom: Math.max(18, insets.bottom + 12),
              },
            ]}
          >
            {/* Top Drag Handle Pill */}
            <View style={styles.handleWrap}>
              <View
                style={[
                  styles.handleBar,
                  { backgroundColor: theme.outlineVariant },
                ]}
              />
            </View>

            {/* Header */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, gap: 5 }}>
                <Text style={[styles.modalTitle, { color: theme.onSurface }]}>
                  Chọn khung giờ ca làm
                </Text>
                <View style={styles.metaRow}>
                  <View
                    style={[
                      styles.shiftBadge,
                      { backgroundColor: shiftBadgeColors.bg },
                    ]}
                  >
                    <ShiftIcon size={12} color={shiftBadgeColors.fg} />
                    <Text
                      style={[
                        styles.shiftBadgeText,
                        { color: shiftBadgeColors.fg },
                      ]}
                    >
                      {previewShiftName}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.durationBadge,
                      { backgroundColor: theme.surfaceContainerLow },
                    ]}
                  >
                    <Text
                      style={[
                        styles.durationText,
                        { color: theme.onSurfaceVariant },
                      ]}
                    >
                      {previewDuration}
                    </Text>
                  </View>
                </View>
              </View>

              <Pressable
                onPress={() => setIsOpen(false)}
                hitSlop={8}
                style={[
                  styles.closeBtn,
                  { backgroundColor: theme.surfaceContainerLow },
                ]}
              >
                <X size={16} color={theme.onSurfaceVariant} />
              </Pressable>
            </View>

            {/* Quick 1-Tap Presets */}
            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.presetsRow}
            >
              {QUICK_PRESETS.map((p) => {
                const isActive =
                  draftStartHour === p.sh &&
                  draftStartMin === p.sm &&
                  draftEndHour === p.eh &&
                  draftEndMin === p.em;
                return (
                  <Pressable
                    key={p.label}
                    onPress={() => applyPreset(p.sh, p.sm, p.eh, p.em)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: isActive
                          ? theme.primaryFixed
                          : theme.surfaceContainerLow,
                        borderColor: isActive
                          ? theme.primary
                          : theme.outlineVariant,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        {
                          color: isActive
                            ? theme.primary
                            : theme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Start / End Tab Selector */}
            <View style={styles.tabRow}>
              <Pressable
                onPress={() => setActiveField('start')}
                style={[
                  styles.tabCard,
                  {
                    backgroundColor:
                      activeField === 'start'
                        ? theme.isDark
                          ? `${theme.primary}22`
                          : theme.primaryFixed
                        : theme.surfaceContainerLow,
                    borderColor:
                      activeField === 'start'
                        ? theme.primary
                        : theme.outlineVariant,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    {
                      color:
                        activeField === 'start'
                          ? theme.primary
                          : theme.outline,
                    },
                  ]}
                >
                  BẮT ĐẦU
                </Text>
                <Text
                  style={[
                    styles.tabTime,
                    {
                      color:
                        activeField === 'start'
                          ? theme.primary
                          : theme.onSurface,
                    },
                  ]}
                >
                  {formatClockTime(draftStartHour, draftStartMin)}
                </Text>
              </Pressable>

              <Text style={[styles.tabArrow, { color: theme.outline }]}>→</Text>

              <Pressable
                onPress={() => setActiveField('end')}
                style={[
                  styles.tabCard,
                  {
                    backgroundColor:
                      activeField === 'end'
                        ? theme.isDark
                          ? `${theme.primary}22`
                          : theme.primaryFixed
                        : theme.surfaceContainerLow,
                    borderColor:
                      activeField === 'end'
                        ? theme.primary
                        : theme.outlineVariant,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    {
                      color:
                        activeField === 'end' ? theme.primary : theme.outline,
                    },
                  ]}
                >
                  KẾT THÚC
                </Text>
                <Text
                  style={[
                    styles.tabTime,
                    {
                      color:
                        activeField === 'end'
                          ? theme.primary
                          : theme.onSurface,
                    },
                  ]}
                >
                  {formatClockTime(draftEndHour, draftEndMin)}
                </Text>
              </Pressable>
            </View>

            {/* Unified Dual Smooth Wheel Picker (Hours + 00/15/30/45 Minutes) */}
            <View
              style={[
                styles.wheelContainer,
                {
                  backgroundColor: theme.surfaceContainerLow,
                  borderColor: theme.outlineVariant,
                },
              ]}
            >
              {/* Single continuous selection band spanning across HH : MM */}
              <View
                pointerEvents="none"
                style={[
                  styles.unifiedHighlightBand,
                  {
                    backgroundColor: theme.isDark
                      ? `${theme.primary}24`
                      : theme.primaryFixed,
                    borderColor: theme.isDark
                      ? `${theme.primary}66`
                      : `${theme.primary}38`,
                  },
                ]}
              />

              <WheelColumn
                items={HOURS}
                selectedValue={currentHour}
                label="GIỜ"
                onSelect={handleSelectHour}
                resetKey={`h-${syncCounter}-${activeField}`}
              />

              <Text style={[styles.colonText, { color: theme.primary }]}>:</Text>

              <WheelColumn
                items={MINUTE_STOPS}
                selectedValue={currentMin}
                label="PHÚT"
                onSelect={handleSelectMinute}
                resetKey={`m-${syncCounter}-${activeField}`}
              />
            </View>

            {/* Action Buttons */}
            <View style={styles.footerRow}>
              <Pressable
                onPress={() => setIsOpen(false)}
                style={[
                  styles.cancelBtn,
                  {
                    backgroundColor: theme.surfaceContainerLow,
                    borderColor: theme.outlineVariant,
                  },
                ]}
              >
                <Text
                  style={[styles.cancelBtnText, { color: theme.onSurface }]}
                >
                  Hủy
                </Text>
              </Pressable>

              <Pressable onPress={handleConfirm} style={styles.confirmBtnWrap}>
                <LinearGradient
                  colors={theme.buttonGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.confirmBtn}
                >
                  <Check size={16} color={theme.onPrimary} strokeWidth={2.5} />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                    style={[styles.confirmBtnText, { color: theme.onPrimary }]}
                  >
                    Xác nhận • {formatClockTime(draftStartHour, draftStartMin)} –{' '}
                    {formatClockTime(draftEndHour, draftEndMin)}
                  </Text>
                </LinearGradient>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  timeBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    borderWidth: 1.25,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  dash: {
    fontSize: 14,
    fontWeight: '800',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.56)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1.5,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 12,
  },
  handleWrap: {
    alignItems: 'center',
    paddingBottom: 2,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 999,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  modalTitle: {
    fontSize: 16.5,
    fontWeight: '800',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  shiftBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  shiftBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  durationBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
  },
  durationText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  presetChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tabCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 1,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  tabTime: {
    fontSize: 19,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  tabArrow: {
    fontSize: 16,
    fontWeight: '800',
  },
  wheelContainer: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
    gap: 10,
  },
  unifiedHighlightBand: {
    position: 'absolute',
    left: 14,
    right: 14,
    top: 10 + 18 + ITEM_HEIGHT * 2,
    height: ITEM_HEIGHT,
    borderRadius: 12,
    borderWidth: 1,
  },
  wheelColWrap: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  wheelColLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    height: 13,
  },
  wheelViewport: {
    width: '100%',
    height: WHEEL_HEIGHT,
    position: 'relative',
    overflow: 'hidden',
  },
  fadeTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: ITEM_HEIGHT * 1.45,
  },
  fadeBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: ITEM_HEIGHT * 1.45,
  },
  wheelItem: {
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelItemText: {
    fontVariant: ['tabular-nums'],
  },
  colonText: {
    fontSize: 22,
    fontWeight: '800',
    marginTop: 18,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  cancelBtn: {
    flex: 0.75,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  confirmBtnWrap: {
    flex: 1.65,
  },
  confirmBtn: {
    height: 44,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  confirmBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
