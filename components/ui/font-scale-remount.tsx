import { Fragment, ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';

/**
 * Builds its children anew when the system font size changes.
 *
 * MainActivity keeps running when the font size is changed in the system
 * settings (plugins/with-font-scale-config.js), so the open screen stays.
 * React Native then draws every text that was already on screen at the new
 * size, but in the box it measured for the old one: lines lose their
 * descenders ("Reservierungen", "Montag") or their last line. Its renderer
 * does not measure a text again when only the font scale changed, a text
 * with new props it does. Giving the content a new key mounts fresh text.
 *
 * State held above this component (the open reservation, the selected
 * table, a loyalty card) stays; state inside it (typed text in a form that
 * is open) starts over. Font size changes are rare; cut-off text everywhere
 * is the worse outcome.
 */
export function FontScaleRemount({ children }: { children: ReactNode }) {
  const { fontScale } = useWindowDimensions();
  return <Fragment key={String(fontScale)}>{children}</Fragment>;
}
