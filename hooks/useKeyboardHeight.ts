import { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';

/**
 * Tracks live soft keyboard height reliably inside translucent Android `<Modal>`
 * dialogs while automatically guarding against double-padding on Android OEMs/OS
 * versions that already shrink the window via `adjustResize`.
 */
export function useKeyboardHeight(active = true): number {
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const baseWindowHeightRef = useRef(Dimensions.get('window').height);

  useEffect(() => {
    if (!active || Platform.OS === 'web') {
      setKeyboardHeight(0);
      return;
    }

    // Record baseline window height before keyboard appears
    baseWindowHeightRef.current = Dimensions.get('window').height;

    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const rawHeight = Math.round(e.endCoordinates?.height ?? 0);
      if (rawHeight <= 0) {
        setKeyboardHeight(0);
        return;
      }

      if (Platform.OS === 'android') {
        const currentWinH = Dimensions.get('window').height;
        const osShrunk = Math.max(0, baseWindowHeightRef.current - currentWinH);
        // Only apply the portion NOT already compensated by Android adjustResize
        const effective = Math.max(0, Math.round(rawHeight - osShrunk));
        setKeyboardHeight(effective);
      } else {
        setKeyboardHeight(rawHeight);
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
      baseWindowHeightRef.current = Dimensions.get('window').height;
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [active]);

  return keyboardHeight;
}
