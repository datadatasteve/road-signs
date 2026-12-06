// Stands in for a native module that throws while being imported, which is what
// expo-notifications does on Android inside Expo Go since SDK 53.
throw new Error(
  'expo-notifications: Android Push notifications (remote notifications) functionality ' +
  'provided by expo-notifications was removed from Expo Go with the release of SDK 53.',
);
