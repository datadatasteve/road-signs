// Dynamic Expo config (SDK 57): merged on top of app.json at config-evaluation time.
//
// Why this file exists: the Google Maps Android SDK key must be present for
// standalone APK builds, but it is a secret and must never be committed.
// app.json stays secret-free; the key is injected from the environment here:
//
//   - Local (expo start / prebuild / local builds): set it in `.env.local`
//     (gitignored — see .env.example). The Expo CLI loads .env files
//     automatically, so process.env is populated before this file runs.
//   - EAS cloud builds (.env.local never reaches EAS servers): store it in
//     Expo Services with `eas env:set --name GOOGLE_MAPS_API_KEY --value <key>
//     --environment preview --visibility secret`; the eas.json profiles
//     declare which environment each build uses.
//
// Without a key the config resolves exactly like app.json — fine for Expo Go,
// which supplies its own key; standalone builds simply won't have map tiles.

module.exports = ({ config }) => {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return { ...config };
  }
  return {
    ...config,
    android: {
      ...config.android,
      config: {
        ...(config.android && config.android.config),
        googleMaps: { apiKey },
      },
    },
  };
};
