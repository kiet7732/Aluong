import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, PanResponder } from 'react-native';

interface UseSwipeDownSheetOptions {
  visible: boolean;
  onClose: () => void;
  dismissThreshold?: number;
}

/**
 * Reusable 60fps swipe-down-to-dismiss gesture for bottom sheets.
 * Never resets `translateY` to 0 during dismissal (prevents the sheet from
 * snapping back up and triggering a second native Modal slide-down animation).
 */
export function useSwipeDownSheet({
  visible,
  onClose,
  dismissThreshold = 85,
}: UseSwipeDownSheetOptions) {
  const translateY = useRef(new Animated.Value(0)).current;
  const isClosingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const resetPosition = useCallback(() => {
    isClosingRef.current = false;
    translateY.setValue(0);
  }, [translateY]);

  // Reset translateY to 0 ONLY when the sheet opens (never on close!)
  useEffect(() => {
    if (visible) {
      isClosingRef.current = false;
      translateY.setValue(0);
    }
  }, [visible, translateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !isClosingRef.current,
        onMoveShouldSetPanResponder: (_, gesture) =>
          !isClosingRef.current &&
          gesture.dy > 4 &&
          Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_, gesture) => {
          if (isClosingRef.current) return;
          if (gesture.dy > 0) {
            translateY.setValue(gesture.dy);
          } else {
            // Subtle rubber-band resistance if pulled slightly upward
            translateY.setValue(gesture.dy * 0.12);
          }
        },
        onPanResponderRelease: (_, gesture) => {
          if (isClosingRef.current) return;

          if (gesture.dy > dismissThreshold || gesture.vy > 0.6) {
            isClosingRef.current = true;
            const screenHeight = Dimensions.get('window').height || 900;
            Animated.timing(translateY, {
              toValue: screenHeight,
              duration: 180,
              useNativeDriver: true,
            }).start(() => {
              // Keep translateY at screenHeight while Modal unmounts so it NEVER
              // snaps back up and slides down a second time.
              onCloseRef.current();
            });
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: true,
              bounciness: 6,
              speed: 16,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          if (isClosingRef.current) return;
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
            bounciness: 5,
          }).start();
        },
      }),
    [dismissThreshold, translateY]
  );

  return {
    translateY,
    panHandlers: panResponder.panHandlers,
    resetPosition,
  };
}
