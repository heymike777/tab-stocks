import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApps } from '@react-native-firebase/app';
import { getAnalytics, logScreenView, setAnalyticsCollectionEnabled, setConsent } from '@react-native-firebase/analytics';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

const preferenceKey = 'tabstocks.analytics.v1';
type Side = 'buy' | 'sell';
type TradeEvent = 'swap_opened' | 'swap_quote_requested' | 'swap_quote_received' | 'swap_signed' | 'swap_confirmed';
type Event =
  | ['stock_opened', { ticker: string; asset_type: 'stock' | 'etf' | 'other' }]
  | ['stock_search_started' | 'stock_quick_actions_opened' | 'wallet_disconnected' | 'wallet_forgotten' | 'watchlist_added' | 'watchlist_removed' | 'alert_deleted' | 'alert_notification_opened']
  | ['stock_filter_applied', { category: string; provider: string }]
  | ['chart_timeframe_selected', { timeframe: string }]
  | ['alert_form_opened', { source: 'alerts' | 'stock_detail' }]
  | ['alert_created', { direction: 'above' | 'below' }]
  | ['wallet_connect_started' | 'wallet_connect_succeeded' | 'wallet_connect_failed' | 'wallet_sign_in_succeeded' | 'wallet_sign_in_failed']
  | ['notifications_permission', { result: 'allowed' | 'denied' | 'settings' }]
  | ['notifications_registration', { result: 'success' | 'error' }]
  | [TradeEvent, { side: Side }]
  | ['swap_failed', { side: Side; stage: 'quote' | 'sign' | 'expired' | 'execute' }];

let activeAnalytics: ReturnType<typeof getAnalytics> | undefined;

export function track(...[name, params]: Event) {
  if (!activeAnalytics) return;
  try {
    // https://firebase.google.com/docs/analytics/events
    activeAnalytics.logEvent(name, params).catch(() => undefined);
  } catch { /* Analytics should never interrupt a user action. */ }
}

export function trackScreen(screen: string) {
  if (!activeAnalytics) return;
  try {
    // https://firebase.google.com/docs/analytics/screenviews
    logScreenView(activeAnalytics, { screen_name: screen, screen_class: screen }).catch(() => undefined);
  } catch { /* Analytics should never interrupt navigation. */ }
}

type Preference = 'loading' | 'enabled' | 'disabled' | 'unavailable';

export function useAnalyticsPreference() {
  const [preference, setPreference] = useState<Preference>('loading');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const client = useRef<ReturnType<typeof getAnalytics> | undefined>(undefined);
  const changing = useRef(false);

  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const app = getApps().find(item => item.name === '[DEFAULT]');
        if (!app || (Platform.OS !== 'ios' && Platform.OS !== 'android')) {
          if (active) setPreference('unavailable');
          return;
        }
        const analytics = getAnalytics(app);
        client.current = analytics;
        const value = await AsyncStorage.getItem(preferenceKey);
        if (!active) return;
        const enabled = value === 'enabled';
        await configure(analytics, enabled);
        if (!active) return;
        activeAnalytics = enabled ? analytics : undefined;
        setPreference(enabled ? 'enabled' : 'disabled');
      } catch {
        if (active) setPreference('unavailable');
      }
    }
    restore();
    return () => { active = false; activeAnalytics = undefined; };
  }, []);

  async function choose(enabled: boolean) {
    const analytics = client.current;
    if (!analytics || changing.current) return;
    changing.current = true;
    setSaving(true);
    setFailed(false);
    const choice = enabled ? 'enabled' : 'disabled';
    try {
      if (!enabled) {
        activeAnalytics = undefined;
        await configure(analytics, false);
      }
      await AsyncStorage.setItem(preferenceKey, choice);
      if (enabled) {
        await configure(analytics, true);
        activeAnalytics = analytics;
      }
      setPreference(choice);
    } catch {
      if (enabled) await configure(analytics, false).catch(() => undefined);
      setFailed(true);
    } finally {
      changing.current = false;
      setSaving(false);
    }
  }

  return { preference, choose, saving, failed };
}

async function configure(analytics: ReturnType<typeof getAnalytics>, enabled: boolean) {
  // https://firebase.google.com/docs/analytics/configure-data-collection
  if (!enabled) await setAnalyticsCollectionEnabled(analytics, false);
  await setConsent(analytics, {
    analytics_storage: enabled,
    ad_storage: false,
    ad_user_data: false,
    ad_personalization: false,
  });
  if (enabled) await setAnalyticsCollectionEnabled(analytics, true);
}
