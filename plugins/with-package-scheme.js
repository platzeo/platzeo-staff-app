// Config plugin: the app also opens links of the scheme `com.platzeo.staff://`.
//
// app.json names one scheme, `platzeo-staff`. With two schemes in `scheme`,
// expo-linking warns on every start of a dev build ("Linking found multiple
// possible URI schemes"), because expo-router builds its root URL without
// naming one. The package name is a scheme expo-linking accepts anyway, so
// it is added here to the intent filter of MainActivity instead of to
// app.json. Both schemes stay registered on the device (DECISIONS.md, "Login
// link of the staff app during the rollout").

const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

function withPackageScheme(config) {
  return withAndroidManifest(config, (mod) => {
    const scheme = mod.android?.package;
    if (!scheme) {
      throw new Error('with-package-scheme: expo.android.package is not set');
    }
    if (!AndroidConfig.Scheme.hasScheme(scheme, mod.modResults)) {
      mod.modResults = AndroidConfig.Scheme.appendScheme(scheme, mod.modResults);
    }
    return mod;
  });
}

module.exports = withPackageScheme;
