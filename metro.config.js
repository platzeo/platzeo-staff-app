// Expo's default Metro config, plus folders Metro must neither watch nor
// resolve from: the output of native Gradle builds. A debug or release
// build writes `android/build`, `.cxx` and `.gradle` folders into this
// project's android/ and into every native package under node_modules
// (about 9,500 of 15,500 folders). On Windows Metro's file watcher sets up
// a watch for each folder, and with all of them it ran past its four-minute
// limit: "Failed to start watch mode." No JavaScript lives in these folders.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

const SEP = '[\\\\/]';
const END = '(?:[\\\\/]|$)';

const nativeBuildOutput = [
  // android/build, android/app/build, node_modules/<pkg>/android/build and
  // the Gradle plugins' own build folders below android/
  new RegExp(`${SEP}android${SEP}(?:[^\\\\/]+${SEP})*build${END}`),
  // build folders of the Gradle plugins that live outside android/
  // (@react-native/gradle-plugin, expo-module-gradle-plugin)
  new RegExp(`gradle-plugin${SEP}(?:[^\\\\/]+${SEP})*build${END}`),
  // native compiler output and Gradle's project caches
  new RegExp(`${SEP}\\.(?:cxx|gradle)${END}`),
];

const existing = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
  ...nativeBuildOutput,
];

module.exports = config;
