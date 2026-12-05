import { useEffect, useState } from 'react';
import {
  AppState,
  Linking,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  getInitialNotification,
  getMessaging,
  getToken,
  isAutoInitEnabled,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  setAutoInitEnabled,
  type RemoteMessage,
} from '@react-native-firebase/messaging';
import { isAndroidFirebaseConfigured } from './firebaseRuntime.android';
import type { NotificationsProps } from './Notifications';

const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
type Alert = { title: string; body?: string; mint?: string };

export function Notifications(props: NotificationsProps) {
  return isAndroidFirebaseConfigured() ? <AndroidNotifications {...props} /> : null;
}

function AndroidNotifications({ visible, onToken, onOpenAsset }: NotificationsProps) {
  const messaging = getMessaging();
  const [registrationToken, setRegistrationToken] = useState<string>();
  const [alert, setAlert] = useState<Alert>();
  const [pending, setPending] = useState(false);
  const [needsSettings, setNeedsSettings] = useState(false);
  const [showTestToken, setShowTestToken] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let active = true;

    function displayNotification(message: RemoteMessage | null) {
      if (!active || !message?.notification) return;
      const { title, body } = message.notification;
      const mint = message.data?.assetMint;
      setAlert({ title: title || 'TabStocks alert', body, mint: typeof mint === 'string' ? mint : undefined });
    }

    function openNotification(message: RemoteMessage | null) {
      if (!active || !message) return;
      const mint = message.data?.assetMint;
      if (typeof mint === 'string') onOpenAsset(mint);
      else displayNotification(message);
    }

    async function refreshRegistration() {
      try {
        const allowed =
          Number(Platform.Version) < 33 ||
          (await PermissionsAndroid.check(permission));
        const token =
          allowed && isAutoInitEnabled(messaging)
            ? await getToken(messaging)
            : undefined;
        if (active) {
          setRegistrationToken(token);
          if (allowed) setNeedsSettings(false);
        }
      } catch {
        if (active) setError('Could not register this device. Try again.');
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
  }, [messaging, onOpenAsset]);

  useEffect(() => {
    onToken(registrationToken);
  }, [registrationToken, onToken]);

  async function enableNotifications() {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      if (needsSettings) {
        await Linking.openSettings();
        return;
      }
      if (Number(Platform.Version) >= 33) {
        const status = await PermissionsAndroid.request(permission);
        if (status !== PermissionsAndroid.RESULTS.GRANTED) {
          setNeedsSettings(
            status === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
          );
          setError('Allow notifications to receive price alerts.');
          return;
        }
      }
      await setAutoInitEnabled(messaging, true);
      setRegistrationToken(await getToken(messaging));
    } catch {
      setError('Could not register this device. Try again.');
    } finally {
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
      <Text accessibilityRole="header" style={styles.heading}>
        Notifications
      </Text>
      {registrationToken ? (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          Notifications enabled
        </Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: pending }}
          disabled={pending}
          onPress={enableNotifications}
          style={styles.button}
        >
          <Text style={styles.buttonText}>
            {pending
              ? 'Enabling notifications…'
              : needsSettings
              ? 'Open notification settings'
              : 'Enable notifications'}
          </Text>
        </Pressable>
      )}
      {!registrationToken && error && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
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
    borderTopWidth: 1,
    borderTopColor: '#364148',
    gap: 12,
    paddingTop: 16,
  },
  heading: { color: '#f5f7fa', fontSize: 18, fontWeight: '700' },
  body: { color: '#b8c2ca', fontSize: 15, lineHeight: 22 },
  error: { color: '#ffacac', fontSize: 15, lineHeight: 22 },
  button: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
    backgroundColor: '#243c33',
    padding: 12,
  },
  buttonText: { color: '#acf0d3', fontSize: 15, fontWeight: '700' },
  testButton: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  alert: { borderRadius: 10, backgroundColor: '#21302c', gap: 4, padding: 12 },
});
