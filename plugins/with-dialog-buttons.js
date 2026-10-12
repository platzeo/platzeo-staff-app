// Config plugin: the buttons of the app's dialogs keep their own spelling.
//
// `Alert.alert` opens an AppCompat AlertDialog in the activity's theme. Its
// buttons take `textAllCaps` from AppCompat's button style, so "Abmelden"
// showed as "ABMELDEN". This gives AppTheme an alert dialog theme whose
// button style turns that off. Everything else of the dialog (colours, dark
// mode) still comes from AppTheme, because the dialog theme is an overlay.
//
// Android's own dialogs, such as the permission question for notifications,
// are drawn by the system and keep its style.

const { AndroidConfig, withAndroidStyles } = require('expo/config-plugins');

const DIALOG = { name: 'AppAlertDialog', parent: 'ThemeOverlay.AppCompat.Dialog.Alert' };
const BUTTON = {
  name: 'AppAlertDialogButton',
  parent: 'Widget.AppCompat.Button.ButtonBar.AlertDialog',
};

function setItem(xml, parent, name, value) {
  return AndroidConfig.Styles.assignStylesValue(xml, { add: true, parent, name, value });
}

function withDialogButtons(config) {
  return withAndroidStyles(config, (mod) => {
    let xml = mod.modResults;
    xml = setItem(xml, BUTTON, 'android:textAllCaps', 'false');
    xml = setItem(xml, BUTTON, 'textAllCaps', 'false');
    xml = setItem(xml, DIALOG, 'buttonBarButtonStyle', `@style/${BUTTON.name}`);
    xml = setItem(xml, AndroidConfig.Styles.getAppThemeGroup(), 'alertDialogTheme', `@style/${DIALOG.name}`);
    mod.modResults = xml;
    return mod;
  });
}

module.exports = withDialogButtons;
