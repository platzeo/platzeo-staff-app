import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * How far the on-screen keyboard covers a view that is `rootHeight` dp high
 * and starts at the top of the screen.
 *
 * With edge-to-edge the system does not resize the window for the keyboard,
 * and a Modal is a window of its own, so screens and sheets make room
 * themselves. Passing the measured height keeps this correct either way: if
 * the system did resize the window, the root is already shorter and the
 * overlap comes out as zero instead of being counted twice.
 */
export function useKeyboardOverlap(rootHeight: number): number {
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (e) => setKeyboardTop(e.endCoordinates.screenY));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardTop(null));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (keyboardTop == null || !rootHeight) return 0;
  return Math.max(0, rootHeight - keyboardTop);
}

/** Whether the on-screen keyboard is up. Android's Back hides it and leaves the field focused. */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}
