/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock('../Notifications', () => ({ Notifications: () => null }));
jest.mock('@solana-mobile/seeker-connect-react-native', () => ({
  SeekerConnectButton: 'SeekerConnectButton',
}));
jest.mock('../wallet', () => ({
  seekerAvailable: jest.fn().mockResolvedValue(false),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});

test('renders correctly', async () => {
  await ReactTestRenderer.act(() => {
    ReactTestRenderer.create(<App />);
  });
});
