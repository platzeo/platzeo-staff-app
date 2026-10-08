// Config plugin: the window behind the React views has the colour of the
// app's own background, in light and in dark.
//
// Without it the window is white (or black) for a moment between the splash
// screen and the first frame, and behind the keyboard while it slides.
// app.json's `backgroundColor` knows one colour only, so the two values are
// written here: `app_background` in values/colors.xml and
// values-night/colors.xml, and `android:windowBackground` of AppTheme.
//
// Options: { light: '#rrggbb', dark: '#rrggbb' }. The defaults are
// `surface` of the two palettes in lib/theme.ts.

const {
  AndroidConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
} = require('expo/config-plugins');

const COLOR_NAME = 'app_background';

function withAppBackground(config, { light = '#f7f9fb', dark = '#0f1416' } = {}) {
  config = withAndroidColors(config, (mod) => {
    mod.modResults = AndroidConfig.Colors.assignColorValue(mod.modResults, {
      name: COLOR_NAME,
      value: light,
    });
    return mod;
  });
  config = withAndroidColorsNight(config, (mod) => {
    mod.modResults = AndroidConfig.Colors.assignColorValue(mod.modResults, {
      name: COLOR_NAME,
      value: dark,
    });
    return mod;
  });
  return withAndroidStyles(config, (mod) => {
    mod.modResults = AndroidConfig.Styles.assignStylesValue(mod.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:windowBackground',
      value: `@color/${COLOR_NAME}`,
    });
    return mod;
  });
}

module.exports = withAppBackground;
