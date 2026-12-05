import { getApps } from '@react-native-firebase/app';
import { getCrashlytics } from '@react-native-firebase/crashlytics';
import {
  deleteToken,
  getMessaging,
  setAutoInitEnabled,
  setBackgroundMessageHandler,
} from '@react-native-firebase/messaging';
import { Platform } from 'react-native';

export function isAndroidFirebaseConfigured() {
  return (
    Platform.OS === 'android' && getApps().some(app => app.name === '[DEFAULT]')
  );
}

export function startAndroidFirebase() {
  if (!isAndroidFirebaseConfigured()) return;

  // Constructing the module attaches the JavaScript exception handlers.
  getCrashlytics();

  // Android displays notification payloads in the tray. The foreground
  // listener and notification-open callbacks update the React UI.
  setBackgroundMessageHandler(getMessaging(), async () => {});
}

export async function revokeNotificationRegistration() {
  if (!isAndroidFirebaseConfigured()) return;
  const messaging = getMessaging();
  await setAutoInitEnabled(messaging, false);
  await deleteToken(messaging);
}
