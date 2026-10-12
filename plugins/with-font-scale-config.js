// Config plugin: a change of the system font size does not restart the app.
//
// Without `fontScale` in `android:configChanges` of MainActivity, Android
// destroys and recreates the activity when the font size is changed in the
// system settings, and the app came back on its first screen (an open
// reservation or loyalty card was gone). With it the activity stays.
//
// This holds for the usual way, the system settings, while the app waits in
// the background. React Native draws the text that was already on screen at
// the new size but keeps its old boxes; components/ui/font-scale-remount.tsx
// mounts the screens' content anew so that it is measured again. A change
// while the app is in front (split screen on a
// tablet) left larger text cut off in boxes of the old size, so in that case
// MainActivity recreates itself, as Android did before.
//
// Running it twice changes nothing: the second run finds its own marker.

const { AndroidConfig, withAndroidManifest, withMainActivity } = require('expo/config-plugins');

const ADD = ['fontScale'];
const MARKER = '// platzeo: font-scale';

const IMPORTS = [
  'import android.content.res.Configuration',
  'import androidx.lifecycle.Lifecycle',
];

const METHODS = `
  ${MARKER}
  // fontScale is in android:configChanges, so a new system font size lands
  // here instead of recreating the activity. Changed in the system settings,
  // the app is in the background, and React Native lays its text out at the
  // new size when the app comes back: the open screen stays. Changed while
  // the app is in front (split screen), React Native keeps the old text
  // boxes and the larger text is cut off; then the activity is recreated as
  // before this change.
  private var fontScaleSeen = 0f

  override fun onResume() {
    super.onResume()
    fontScaleSeen = resources.configuration.fontScale
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    val before = fontScaleSeen
    super.onConfigurationChanged(newConfig)
    if (before != 0f && before != newConfig.fontScale &&
        lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
      recreate()
    }
  }

`;

const CLASS_OPEN = /class MainActivity\s*:\s*ReactActivity\(\)\s*\{\n/;

function addConfigChanges(value) {
  const parts = (value || '').split('|').filter(Boolean);
  for (const item of ADD) {
    if (!parts.includes(item)) parts.push(item);
  }
  return parts.join('|');
}

function patchMainActivity(source) {
  if (source.includes(MARKER)) return source;
  if (!CLASS_OPEN.test(source)) {
    throw new Error(
      'with-font-scale-config: MainActivity does not start with "class MainActivity : ReactActivity() {". ' +
        'The template changed; adapt plugins/with-font-scale-config.js.',
    );
  }
  let out = source.replace(CLASS_OPEN, (open) => open + METHODS);
  const missing = IMPORTS.filter((line) => !out.includes(line + '\n'));
  if (missing.length) {
    out = out.replace(/^(package [^\n]+\n)/, `$1\n${missing.join('\n')}\n`);
  }
  return out;
}

function withFontScaleConfig(config) {
  config = withAndroidManifest(config, (mod) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults);
    activity.$['android:configChanges'] = addConfigChanges(activity.$['android:configChanges']);
    return mod;
  });
  return withMainActivity(config, (mod) => {
    if (mod.modResults.language !== 'kt') {
      throw new Error('with-font-scale-config: expected a Kotlin MainActivity.');
    }
    mod.modResults.contents = patchMainActivity(mod.modResults.contents);
    return mod;
  });
}

module.exports = withFontScaleConfig;
module.exports.addConfigChanges = addConfigChanges;
module.exports.patchMainActivity = patchMainActivity;
