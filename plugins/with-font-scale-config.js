// Config plugin: a change of the system font size does not restart the app.
//
// Without `fontScale` in `android:configChanges` of MainActivity, Android
// destroys and recreates the activity when the font size is changed in the
// system settings, and the app came back on its first screen (an open
// reservation or loyalty card was gone). With it the activity stays; React
// Native reads the new scale when the app comes back to the foreground
// (DeviceInfoModule.onHostResume) and lays the text out again.

const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const ADD = ['fontScale'];

function addConfigChanges(value) {
  const parts = (value || '').split('|').filter(Boolean);
  for (const item of ADD) {
    if (!parts.includes(item)) parts.push(item);
  }
  return parts.join('|');
}

function withFontScaleConfig(config) {
  return withAndroidManifest(config, (mod) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    activity.$['android:configChanges'] = addConfigChanges(activity.$['android:configChanges']);
    return mod;
  });
}

module.exports = withFontScaleConfig;
module.exports.addConfigChanges = addConfigChanges;
