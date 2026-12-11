import { getApps } from '@react-native-firebase/app';
import { getCrashlytics } from '@react-native-firebase/crashlytics';

export function startFirebase() {
  if (getApps().some(app => app.name === '[DEFAULT]')) getCrashlytics();
}
