import { useCallback, useEffect, useRef, useState } from 'react';
import { getApps } from '@react-native-firebase/app';
import {
  ActivityIndicator,
  AppState,
  Image,
  Linking,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  AuthorizationStatus,
  getInitialNotification,
  getMessaging,
  getToken,
  isAutoInitEnabled,
  hasPermission,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  requestPermission,
  setAutoInitEnabled,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { colors, ui } from './interface';
import { track } from './analytics';
export type NotificationsProps = {
  visible: boolean;
  onToken: (token: string | undefined) => void;
  onOpenAsset: (mint: string) => void;
  onAlertReceived: () => void;
};

const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
type Alert = { title: string; body?: string; mint?: string };

class PushRegistrationError extends Error {}

function registrationErrorMessage(error: unknown) {
  return error instanceof PushRegistrationError
    ? error.message
    : 'Could not register this device. Try again.';
}

function wait(delay: number) {
  return new Promise<void>(resolve => setTimeout(resolve, delay));
}

async function registerForAPNs() {
  const nativeRegistration = NativeModules.TabStocksPushRegistration as { register: () => Promise<void> } | undefined;
  if (!nativeRegistration) {
    throw new PushRegistrationError('Apple Push Notifications registration is unavailable in this build.');
  }
  try {
    await nativeRegistration.register();
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if (code === 'apns-timeout') {
      throw new PushRegistrationError('Apple Push Notifications did not respond. Try again.');
    }
    if (code === 'apns-simulator') {
      throw new PushRegistrationError('Use an iPhone to enable push notifications.');
    }
    const systemError = typeof code === 'string' && /^apns:[\w.]{1,80}:-?\d{1,10}$/.test(code)
      ? ` (${code.slice('apns:'.length)})`
      : '';
    throw new PushRegistrationError(`Could not register with Apple Push Notifications${systemError}. Try again.`);
  }
}

export function Notifications(props: NotificationsProps) {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  return getApps().some(app => app.name === '[DEFAULT]') ? <DeviceNotifications {...props} /> : null;
}

function DeviceNotifications({ visible, onToken, onOpenAsset, onAlertReceived }: NotificationsProps) {
  const messaging = getMessaging();
  const [registrationToken, setRegistrationToken] = useState<string>();
  const [alert, setAlert] = useState<Alert>();
  const [pending, setPending] = useState(false);
  const [needsSettings, setNeedsSettings] = useState(false);
  const [showTestToken, setShowTestToken] = useState(false);
  const [registrationError, setError] = useState<string>();
  const enabling = useRef(false);
  const registrationRequested = useRef(false);
  const tokenRequest = useRef<Promise<string> | null>(null);
  const isIOS = Platform.OS === 'ios';

  const getDeviceToken = useCallback(() => {
    async function fetchToken() {
      if (!isAutoInitEnabled(messaging)) await setAutoInitEnabled(messaging, true);
      return getToken(messaging);
    }

    tokenRequest.current ??= (async () => {
      if (isIOS) await registerForAPNs();
      try {
        return await fetchToken();
      } catch (error) {
        if (!isIOS) throw error;
        // Firebase can briefly fail while associating the APNs and FCM tokens.
        await wait(750);
        try {
          return await fetchToken();
        } catch {
          throw new PushRegistrationError('Could not receive a Firebase notification token. Try again.');
        }
      }
    })().finally(() => { tokenRequest.current = null; });
    return tokenRequest.current;
  }, [isIOS, messaging]);

  useEffect(() => {
    let active = true;

    function displayNotification(message: RemoteMessage | null) {
      if (!active || !message?.notification) return;
      const { title, body } = message.notification;
      const mint = message.data?.assetMint;
      if (message.data?.alertId) onAlertReceived();
      if (isIOS) return;
      setAlert({ title: title || 'TabStocks alert', body, mint: typeof mint === 'string' ? mint : undefined });
    }

    function openNotification(message: RemoteMessage | null) {
      if (!active || !message) return;
      const mint = message.data?.assetMint;
      if (typeof mint === 'string') {
        if (message.data?.alertId) track('alert_notification_opened');
        onAlertReceived();
        onOpenAsset(mint);
      }
      else displayNotification(message);
    }

    let registrationRevision = 0;
    async function refreshRegistration() {
      if (enabling.current) return;
      const request = ++registrationRevision;
      const isCurrent = () => active && request === registrationRevision && !enabling.current;
      try {
        const status = isIOS ? await hasPermission(messaging) : undefined;
        const allowed = status === undefined
          ? Number(Platform.Version) < 33 || await PermissionsAndroid.check(permission)
          : status >= AuthorizationStatus.AUTHORIZED;
        if (!isCurrent()) return;
        const token = allowed && (isIOS || registrationRequested.current || isAutoInitEnabled(messaging))
          ? await getDeviceToken()
          : undefined;
        if (!isCurrent()) return;
        setRegistrationToken(token);
        if (token) {
          registrationRequested.current = false;
          setError(undefined);
        }
        if (isIOS) setNeedsSettings(status === AuthorizationStatus.DENIED);
        else if (allowed) setNeedsSettings(false);
      } catch (error) {
        if (isCurrent()) setError(registrationErrorMessage(error));
      }
    }

    const unsubscribeMessages = onMessage(messaging, displayNotification);
    const unsubscribeOpens = onNotificationOpenedApp(
      messaging,
      openNotification,
    );
    const unsubscribeTokens = onTokenRefresh(messaging, () => {
      refreshRegistration();
    });
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') refreshRegistration();
    });

    refreshRegistration();
    getInitialNotification(messaging)
      .then(openNotification)
      .catch(() => undefined);

    return () => {
      active = false;
      unsubscribeMessages();
      unsubscribeOpens();
      unsubscribeTokens();
      appState.remove();
    };
  }, [getDeviceToken, isIOS, messaging, onAlertReceived, onOpenAsset]);

  useEffect(() => {
    onToken(registrationToken);
  }, [registrationToken, onToken]);

  async function enableNotifications() {
    if (enabling.current) return;
    enabling.current = true;
    setPending(true);
    setError(undefined);
    try {
      if (needsSettings) {
        registrationRequested.current = true;
        await Linking.openSettings();
        track('notifications_permission', { result: 'settings' });
        return;
      }
      if (isIOS) {
        const current = await hasPermission(messaging);
        const status = current === AuthorizationStatus.NOT_DETERMINED
          ? await requestPermission(messaging)
          : current;
        if (status < AuthorizationStatus.AUTHORIZED) {
          track('notifications_permission', { result: 'denied' });
          setNeedsSettings(status === AuthorizationStatus.DENIED);
          setError('Allow notifications to receive price alerts.');
          return;
        }
      } else if (Number(Platform.Version) >= 33) {
        const status = await PermissionsAndroid.request(permission);
        if (status !== PermissionsAndroid.RESULTS.GRANTED) {
          track('notifications_permission', { result: 'denied' });
          setNeedsSettings(
            status === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
          );
          setError('Allow notifications to receive price alerts.');
          return;
        }
      }
      track('notifications_permission', { result: 'allowed' });
      registrationRequested.current = true;
      const token = await getDeviceToken();
      registrationRequested.current = false;
      setRegistrationToken(token);
    } catch (error) {
      track('notifications_registration', { result: 'error' });
      setError(registrationErrorMessage(error));
    } finally {
      enabling.current = false;
      setPending(false);
    }
  }

  const alertNotice = alert && (
    <View accessibilityLiveRegion="polite" style={styles.alert}>
      <Text style={styles.heading}>{alert.title}</Text>
      {alert.body && <Text style={styles.body}>{alert.body}</Text>}
      {alert.mint && (
        <Pressable accessibilityRole="button" style={styles.testButton} onPress={() => {
          onOpenAsset(alert.mint!);
          setAlert(undefined);
        }}>
          <Text style={styles.buttonText}>Open stock</Text>
        </Pressable>
      )}
    </View>
  );

  if (!visible) return alertNotice || null;
  return (
    <View style={styles.section}>
      <View style={ui.row}>
        <View style={styles.bellBox}>
          <Image
            source={registrationToken ? require('./assets/tab-icons/alerts-active.png') : require('./assets/tab-icons/alerts.png')}
            accessible={false}
            style={[styles.bell, registrationToken && styles.bellEnabled]}
          />
        </View>
        <Text accessibilityRole="header" style={[styles.heading, ui.fill]}>Notifications</Text>
      </View>
      {registrationToken ? (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          Notifications enabled
        </Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: pending, busy: pending }}
          disabled={pending}
          onPress={enableNotifications}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        >
          {pending && <ActivityIndicator accessible={false} color={colors.green} size="small" />}
          <Text style={styles.buttonText}>
            {pending
              ? 'Enabling notifications…'
              : needsSettings
              ? 'Open notification settings'
              : 'Enable notifications'}
          </Text>
        </Pressable>
      )}
      {!registrationToken && registrationError && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {registrationError}
        </Text>
      )}
      {alertNotice}
      {__DEV__ && registrationToken && (
        <View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showTestToken }}
          onPress={() => setShowTestToken(showing => !showing)}
            style={styles.testButton}
          >
            <Text style={styles.buttonText}>
              {showTestToken ? 'Hide test FCM token' : 'Show test FCM token'}
            </Text>
          </Pressable>
          {showTestToken && (
            <Text
              selectable
              testID="fcm-registration-token"
              style={styles.body}
            >
              {registrationToken}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    gap: 12,
    padding: 12,
  },
  bellBox: { width: 36, height: 36, borderRadius: 12, justifyContent: 'center', alignItems: 'center', backgroundColor: '#202d36' },
  bell: { width: 22, height: 22, tintColor: colors.muted },
  bellEnabled: { tintColor: colors.green },
  heading: { color: '#f5f7fa', fontSize: 18, fontWeight: '700' },
  body: { color: '#b8c2ca', fontSize: 15, lineHeight: 22 },
  error: { color: '#ffacac', fontSize: 15, lineHeight: 22 },
  button: {
    minHeight: 48,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#324b42',
    backgroundColor: '#203730',
    padding: 12,
  },
  buttonPressed: { backgroundColor: '#29473b' },
  buttonText: { color: '#acf0d3', fontSize: 15, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  testButton: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  alert: { borderRadius: 10, backgroundColor: '#21302c', gap: 4, padding: 12 },
});
