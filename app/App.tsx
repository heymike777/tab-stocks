import { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native';
import { Notifications } from './Notifications';
import {
  connectWallet,
  disconnectWallet,
  seekerAvailable,
  signTestMessage,
  signTestTransaction,
  type WalletSession,
} from './wallet';

export default function App() {
  const [session, setSession] = useState<WalletSession | null>(null);
  const [showSeeker, setShowSeeker] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ text: string; error: boolean }>();
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    seekerAvailable()
      .then(available => {
        if (active) setShowSeeker(available);
      })
      .catch(() => {
        if (active) setShowSeeker(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function run(action: () => Promise<void>, success: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setResult(undefined);
    try {
      await action();
      setResult({ text: success, error: false });
    } catch (error) {
      setResult({
        text: error instanceof Error ? error.message : 'Wallet action failed.',
        error: true,
      });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.screen}>
        <StatusBar barStyle="light-content" />
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.brand}>TabStocks</Text>
          <Text accessibilityRole="header" style={styles.title}>
            Wallet setup
          </Text>
          <Text style={styles.body}>
            Connect a Solana wallet to test message and transaction signing. You
            can use an empty test wallet.
          </Text>
          {Platform.OS !== 'android' ? (
            <Text style={styles.body}>
              Mobile Wallet Adapter is available on Android.
            </Text>
          ) : session ? (
            <View style={styles.actions}>
              <Text style={styles.wallet} selectable>
                {session.address}
              </Text>
              <Action
                label="Sign test message"
                disabled={pending}
                onPress={() =>
                  run(async () => {
                    setSession(await signTestMessage(session));
                  }, 'Message signed.')
                }
              />
              <Action
                label="Sign simulated transaction"
                disabled={pending}
                onPress={() =>
                  run(async () => {
                    setSession(await signTestTransaction(session));
                  }, 'Simulation signed. Nothing was broadcast.')
                }
              />
              <Action
                label="Disconnect"
                disabled={pending}
                onPress={() =>
                  run(async () => {
                    await disconnectWallet(session);
                    setSession(null);
                  }, 'Wallet disconnected.')
                }
              />
            </View>
          ) : (
            <View style={styles.actions}>
              {showSeeker && (
                <SeekerConnectButton
                  theme="dark"
                  style={styles.seeker}
                  enabled={!pending}
                  onPress={() =>
                    run(async () => {
                      setSession(await connectWallet('seeker'));
                    }, 'Wallet connected.')
                  }
                />
              )}
              <Action
                label="Connect wallet"
                disabled={pending}
                onPress={() =>
                  run(async () => {
                    setSession(await connectWallet('mwa'));
                  }, 'Wallet connected.')
                }
              />
            </View>
          )}
          {pending && (
            <Text accessibilityLiveRegion="polite" style={styles.body}>
              Waiting for wallet…
            </Text>
          )}
          {result && (
            <Text
              accessibilityLiveRegion="polite"
              style={result.error ? styles.error : styles.body}
            >
              {result.text}
            </Text>
          )}
          <Notifications />
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Action({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, disabled && styles.disabled]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#101418' },
  content: { padding: 24, gap: 16 },
  brand: { color: '#62e0ab', fontSize: 16, fontWeight: '700' },
  title: { color: '#f5f7fa', fontSize: 32, fontWeight: '700' },
  body: { color: '#b8c2ca', fontSize: 16, lineHeight: 24 },
  actions: { gap: 12, marginTop: 16 },
  seeker: { height: 56 },
  button: {
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#62e0ab',
  },
  buttonText: {
    color: '#0d211a',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  disabled: { opacity: 0.6 },
  wallet: {
    color: '#f5f7fa',
    fontFamily: Platform.OS === 'android' ? 'monospace' : 'Menlo',
  },
  error: { color: '#ffacac', fontSize: 16, lineHeight: 24 },
});
