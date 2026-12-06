const handler = { get: () => () => undefined };
const noop = new Proxy(function () {}, handler);
export default noop;
export const ExecutionEnvironment = { StoreClient: 'storeClient', Standalone: 'standalone' };
export const Platform = { OS: 'android', select: (o) => o.android ?? o.default };
export const Alert = { alert: () => {} };
export const Linking = { openURL: async () => {}, canOpenURL: async () => false };
export function defineTask() {}
export function isTaskDefined() { return true; }
export function setNotificationHandler() {}
export function setNotificationChannelAsync() {}
export function setNotificationCategoryAsync() {}
export function getPermissionsAsync() { return Promise.resolve({ granted: false }); }
export function requestPermissionsAsync() { return Promise.resolve({ granted: false }); }
export function scheduleNotificationAsync() { return Promise.resolve(); }
export function dismissAllNotificationsAsync() { return Promise.resolve(); }
export function reverseGeocodeAsync() { return Promise.resolve([]); }
export function openDatabaseAsync() { return Promise.resolve({}); }
export const AndroidImportance = { HIGH: 4 };
export const AndroidNotificationVisibility = { PUBLIC: 1 };
export const Accuracy = { Balanced: 3, BestForNavigation: 6 };
