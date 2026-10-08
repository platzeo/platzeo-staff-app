// Config plugin: Android Back on the first screen sends the app to the
// background and keeps the activity.
//
// Expo's template finishes the activity on Android 12 and later. The next
// start then rebuilds the whole React tree, and the dev build logged
// "ExpoKeepAwake.activate ... The current activity is no longer available".
// There is no app.json setting for this, so `expo prebuild` rewrites
// `invokeDefaultOnBackPressed` in MainActivity.kt through this plugin.
//
// Running it twice changes nothing: the second run finds its own marker.

const { withMainActivity } = require('expo/config-plugins');

const MARKER = '// platzeo: back-to-background';

const REPLACEMENT = `override fun invokeDefaultOnBackPressed() {
      ${MARKER}
      // Back on the first screen sends the app to the background and keeps the
      // activity. Finishing it made the next start rebuild the whole React
      // tree, and the dev build then logged "ExpoKeepAwake.activate ... The
      // current activity is no longer available".
      if (!moveTaskToBack(false)) {
          // Not possible for this activity: finish it the default way.
          super.invokeDefaultOnBackPressed()
      }
  }
}
`;

// From the method's signature to the closing brace of the class, which is
// the last thing in the template's file.
const METHOD = /override fun invokeDefaultOnBackPressed\(\)\s*\{[\s\S]*\}\s*\}\s*$/;

function patchMainActivity(source) {
  if (source.includes(MARKER)) return source;
  if (!METHOD.test(source)) {
    throw new Error(
      'with-back-to-background: MainActivity has no invokeDefaultOnBackPressed() at its end. ' +
        'The template changed; adapt plugins/with-back-to-background.js.',
    );
  }
  return source.replace(METHOD, REPLACEMENT);
}

function withBackToBackground(config) {
  return withMainActivity(config, (mod) => {
    if (mod.modResults.language !== 'kt') {
      throw new Error('with-back-to-background: expected a Kotlin MainActivity.');
    }
    mod.modResults.contents = patchMainActivity(mod.modResults.contents);
    return mod;
  });
}

module.exports = withBackToBackground;
module.exports.patchMainActivity = patchMainActivity;
