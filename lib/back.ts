/**
 * Android Back on the four tabs.
 *
 * The tab navigator goes back through the tabs in the order they were
 * visited, which is right for the screens behind the menu (Gäste back to
 * Menü, Menü back to the tab it was opened on, Raumplan back to Tische) and
 * wrong for the tabs themselves: Back on Start showed the tab visited
 * before it. The rule: Back on Start moves the app to the background, Back
 * on another tab goes to Start.
 *
 * What is open comes first. A bottom sheet and a dialog are windows of
 * their own and take Back before any of this runs. A sheet in the pane of a
 * tablet registers itself here, and its own handler closes it.
 */
import { useCallback } from 'react';
import { BackHandler } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

let openPaneSheets = 0;

/** A sheet in the detail pane is open on the screen in front. Returns its undo. */
export function paneSheetOpened(): () => void {
  openPaneSheets += 1;
  return () => {
    openPaneSheets = Math.max(0, openPaneSheets - 1);
  };
}

export function useTabBack(action: 'background' | 'start') {
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        // Not ours: the pane's handler closes what is open in it.
        if (openPaneSheets > 0) return false;
        if (action === 'background') BackHandler.exitApp();
        else router.navigate('/(admin)/dashboard');
        return true;
      });
      return () => sub.remove();
    }, [action]),
  );
}
