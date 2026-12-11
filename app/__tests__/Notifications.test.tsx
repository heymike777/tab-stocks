import ReactTestRenderer, { type ReactTestInstance } from 'react-test-renderer';
import { AppState, NativeModules, Platform, Text } from 'react-native';
import {
  AuthorizationStatus,
  getToken,
  hasPermission,
  isAutoInitEnabled,
  requestPermission,
  setAutoInitEnabled,
} from '@react-native-firebase/messaging';
import { Notifications } from '../Notifications';

jest.mock('../analytics', () => ({ track: jest.fn() }));

jest.mock('@react-native-firebase/app', () => ({ getApps: () => [{ name: '[DEFAULT]' }] }));
jest.mock('@react-native-firebase/messaging', () => {
  const instance = {};
  return {
    AuthorizationStatus: { NOT_DETERMINED: -1, DENIED: 0, AUTHORIZED: 1 },
    getMessaging: () => instance,
    getInitialNotification: jest.fn(async () => null),
    getToken: jest.fn(),
    hasPermission: jest.fn(),
    isAutoInitEnabled: jest.fn(),
    onMessage: () => () => undefined,
    onNotificationOpenedApp: () => () => undefined,
    onTokenRefresh: () => () => undefined,
    requestPermission: jest.fn(),
    setAutoInitEnabled: jest.fn(),
  };
});

const noop = () => undefined;
const registerWithApple = jest.fn<Promise<void>, []>();

beforeEach(() => {
  jest.clearAllMocks();
  registerWithApple.mockReset();
  NativeModules.TabStocksPushRegistration = { register: registerWithApple };
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: noop });
});

afterEach(() => {
  delete NativeModules.TabStocksPushRegistration;
  jest.mocked(AppState.addEventListener).mockRestore();
});

function shows(root: ReactTestInstance, text: string) {
  return root.findAllByType(Text).some(node => node.props.children === text);
}

test('waits for native APNs registration before requesting the Firebase token on iPhone', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  const onToken = jest.fn();
  let finishRegistration!: () => void;
  jest.mocked(hasPermission).mockResolvedValue(AuthorizationStatus.NOT_DETERMINED);
  jest.mocked(requestPermission).mockResolvedValue(AuthorizationStatus.AUTHORIZED);
  jest.mocked(isAutoInitEnabled).mockReturnValue(false);
  registerWithApple.mockReturnValue(new Promise(resolve => { finishRegistration = resolve; }));
  jest.mocked(getToken).mockResolvedValue('fcm-token');
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => {
      app = ReactTestRenderer.create(<Notifications visible onToken={onToken} onOpenAsset={noop} onAlertReceived={noop} />);
    });
    const root = app!.root;
    expect(registerWithApple).not.toHaveBeenCalled();
    const enable = root.findAll(node => node.props.accessibilityRole === 'button')[0];
    await ReactTestRenderer.act(async () => { enable.props.onPress(); });
    expect(registerWithApple).toHaveBeenCalledTimes(1);
    expect(getToken).not.toHaveBeenCalled();
    await ReactTestRenderer.act(async () => { finishRegistration(); });

    expect(onToken).toHaveBeenLastCalledWith('fcm-token');
    expect(shows(root, 'Notifications enabled')).toBe(true);
    expect(setAutoInitEnabled).toHaveBeenCalledWith(expect.anything(), true);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    platform.restore();
  }
});

test('shows the native APNs error code and clears the error after resuming', async () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  const appState = jest.mocked(AppState.addEventListener);
  const onToken = jest.fn();
  jest.mocked(hasPermission).mockResolvedValue(AuthorizationStatus.AUTHORIZED);
  jest.mocked(isAutoInitEnabled).mockReturnValue(true);
  registerWithApple
    .mockRejectedValueOnce(Object.assign(new Error('APNs unavailable'), { code: 'apns:NSCocoaErrorDomain:3000' }))
    .mockResolvedValue(undefined);
  jest.mocked(getToken).mockResolvedValue('fcm-token');
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => {
      app = ReactTestRenderer.create(<Notifications visible onToken={onToken} onOpenAsset={noop} onAlertReceived={noop} />);
    });
    const root = app!.root;
    const registrationError = 'Could not register with Apple Push Notifications (NSCocoaErrorDomain:3000). Try again.';
    expect(shows(root, registrationError)).toBe(true);
    expect(getToken).not.toHaveBeenCalled();

    const resume = appState.mock.calls.find(([event]) => event === 'change')?.[1];
    expect(resume).toBeDefined();
    await ReactTestRenderer.act(async () => { resume!('active'); });

    expect(onToken).toHaveBeenLastCalledWith('fcm-token');
    expect(shows(root, 'Notifications enabled')).toBe(true);
    expect(shows(root, registrationError)).toBe(false);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    platform.restore();
  }
});

test('resumes registration when iPhone permission was already granted and retries a transient FCM failure', async () => {
  jest.useFakeTimers();
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  const onToken = jest.fn();
  jest.mocked(hasPermission).mockResolvedValue(AuthorizationStatus.AUTHORIZED);
  jest.mocked(isAutoInitEnabled).mockReturnValue(false);
  jest.mocked(setAutoInitEnabled).mockImplementation(async () => {
    jest.mocked(isAutoInitEnabled).mockReturnValue(true);
  });
  registerWithApple.mockResolvedValue(undefined);
  jest.mocked(getToken)
    .mockRejectedValueOnce(new Error('FCM temporarily unavailable'))
    .mockResolvedValue('fcm-token');
  let app: ReturnType<typeof ReactTestRenderer.create> | undefined;
  try {
    await ReactTestRenderer.act(async () => {
      app = ReactTestRenderer.create(<Notifications visible onToken={onToken} onOpenAsset={noop} onAlertReceived={noop} />);
    });
    expect(registerWithApple).toHaveBeenCalledTimes(1);
    expect(requestPermission).not.toHaveBeenCalled();
    expect(getToken).toHaveBeenCalledTimes(1);
    expect(onToken).toHaveBeenLastCalledWith(undefined);
    await ReactTestRenderer.act(async () => { await jest.advanceTimersByTimeAsync(750); });

    expect(setAutoInitEnabled).toHaveBeenCalledTimes(1);
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(onToken).toHaveBeenLastCalledWith('fcm-token');
    expect(shows(app!.root, 'Notifications enabled')).toBe(true);
  } finally {
    await ReactTestRenderer.act(async () => { app?.unmount(); });
    platform.restore();
    jest.useRealTimers();
  }
});
