import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAnalytics, logScreenView, setAnalyticsCollectionEnabled, setConsent } from '@react-native-firebase/analytics';
import ReactTestRenderer from 'react-test-renderer';
import { Switch } from 'react-native';
import { track, trackScreen, useAnalyticsPreference } from '../analytics';
import { AnalyticsSetting } from '../AnalyticsOptions';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-firebase/app', () => ({ getApps: () => [{ name: '[DEFAULT]' }] }));
jest.mock('@react-native-firebase/analytics', () => {
  const instance = { logEvent: jest.fn().mockResolvedValue(undefined) };
  return {
    getAnalytics: () => instance,
    logScreenView: jest.fn().mockResolvedValue(undefined),
    setAnalyticsCollectionEnabled: jest.fn().mockResolvedValue(undefined),
    setConsent: jest.fn().mockResolvedValue(undefined),
  };
});

test('shows an off switch before consent, restores the saved choice, and stops after opt-out', async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  let state!: ReturnType<typeof useAnalyticsPreference>;
  function Probe() {
    state = useAnalyticsPreference();
    return <AnalyticsSetting {...state} />;
  }
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<Probe />); });
    expect(state.preference).toBe('disabled');
    expect(app!.root.findByType(Switch).props.value).toBe(false);
    trackScreen('Alerts');
    track('alert_created', { direction: 'above' });
    expect(logScreenView).not.toHaveBeenCalled();
    expect(getAnalytics().logEvent).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => { app!.root.findByType(Switch).props.onValueChange(true); });
    expect(state.preference).toBe('enabled');
    expect(setConsent).toHaveBeenLastCalledWith(getAnalytics(), {
      analytics_storage: true, ad_storage: false, ad_user_data: false, ad_personalization: false,
    });
    trackScreen('Alerts');
    track('alert_created', { direction: 'above' });
    expect(logScreenView).toHaveBeenCalledTimes(1);
    expect(getAnalytics().logEvent).toHaveBeenCalledWith('alert_created', { direction: 'above' });

    await ReactTestRenderer.act(async () => { app?.unmount(); });
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<Probe />); });
    expect(app!.root.findByType(Switch).props.value).toBe(true);

    await ReactTestRenderer.act(async () => { app!.root.findByType(Switch).props.onValueChange(false); });
    expect(state.preference).toBe('disabled');
    expect(setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(getAnalytics(), false);
    track('alert_deleted');
    expect(getAnalytics().logEvent).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    await ReactTestRenderer.act(async () => { app = ReactTestRenderer.create(<Probe />); });
    expect(app!.root.findByType(Switch).props.value).toBe(false);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
  }
});
