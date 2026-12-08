import { getApps } from '@react-native-firebase/app';
import { getAuth, getIdToken, onIdTokenChanged, signInAnonymously } from '@react-native-firebase/auth';
import { useCallback, useEffect, useRef, useState } from 'react';

export type GuestAlertsState = {
  token?: string;
  error?: string;
  retry: () => void;
};

export function useGuestAlerts(requested: boolean): GuestAlertsState {
  const [token, setToken] = useState<string>();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const signIn = useRef<ReturnType<typeof signInAnonymously> | null>(null);

  const retry = useCallback(() => {
    setError(undefined);
    setAttempt(value => value + 1);
  }, []);

  useEffect(() => {
    const app = getApps().find(item => item.name === '[DEFAULT]');
    if (!app) {
      if (requested) setError('Price alerts are unavailable in this build.');
      return;
    }

    let active = true;
    let revision = 0;
    let forceRefresh = attempt > 0;
    const auth = getAuth(app);
    const unsubscribe = onIdTokenChanged(auth, user => {
      if (!active) return;
      const request = ++revision;
      const isCurrent = () => active && request === revision;
      if (!user?.isAnonymous) {
        setToken(undefined);
        if (!requested) return;
        if (user) {
          setError('Could not open your guest alerts.');
          return;
        }
        signIn.current ??= signInAnonymously(auth).finally(() => { signIn.current = null; });
        signIn.current.catch(() => {
          if (isCurrent()) setError('Could not open your guest alerts. Try again.');
        });
        return;
      }

      const refresh = forceRefresh;
      forceRefresh = false;
      getIdToken(user, refresh).then(value => {
        if (!isCurrent()) return;
        setToken(value);
        setError(undefined);
      }).catch(() => {
        if (!isCurrent()) return;
        setToken(undefined);
        setError('Could not open your guest alerts. Try again.');
      });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [attempt, requested]);

  return { token, error, retry };
}
