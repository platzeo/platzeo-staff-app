// Config plugin: debug builds keep SYSTEM_ALERT_WINDOW.
//
// app.json blocks that permission (`android.blockedPermissions`), which
// writes `tools:node="remove"` into the main manifest. The remove rule also
// strips the line the debug manifests add for React Native's developer
// overlay. With `tools:node="replace"` on the debug line, the debug build
// keeps the permission and the release build still has none.

const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const VARIANTS = ['debug', 'debugOptimized'];
const PLAIN = /<uses-permission\s+android:name="android\.permission\.SYSTEM_ALERT_WINDOW"\s*\/>/;
const REPLACED =
  '<uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" tools:node="replace"/>';

function patchDebugManifest(source) {
  let out = source.replace(PLAIN, REPLACED);
  if (out.includes('tools:node="replace"') && !out.includes('xmlns:tools=')) {
    out = out.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ');
  }
  return out;
}

function withDebugOverlayPermission(config) {
  return withDangerousMod(config, [
    'android',
    (mod) => {
      for (const variant of VARIANTS) {
        const file = path.join(
          mod.modRequest.platformProjectRoot,
          'app',
          'src',
          variant,
          'AndroidManifest.xml',
        );
        // The template of an older Expo has no debugOptimized variant.
        if (!fs.existsSync(file)) continue;
        const before = fs.readFileSync(file, 'utf8');
        const after = patchDebugManifest(before);
        if (after !== before) fs.writeFileSync(file, after);
      }
      return mod;
    },
  ]);
}

module.exports = withDebugOverlayPermission;
module.exports.patchDebugManifest = patchDebugManifest;
