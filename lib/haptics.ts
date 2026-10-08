/**
 * Short vibrations as feedback for a touch: light for a tab switch or a
 * selection, medium for a quick action, and a success or warning pattern
 * after a write. Off when staff switched "Vibration" off in Einstellungen.
 * Never throws: a device without a vibration motor simply stays quiet.
 */
import * as Haptics from 'expo-haptics';
import { currentPreferences } from './preferences';

function run(fn: () => Promise<void>) {
  if (!currentPreferences().haptics) return;
  fn().catch(() => {});
}

export const haptics = {
  /** Tab switch, picking a row or a filter. */
  selection: () => run(() => Haptics.selectionAsync()),
  /** A quick action was pressed. */
  tap: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** A swipe action opened. */
  nudge: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** A write went through. */
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** A write was refused or failed. */
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
