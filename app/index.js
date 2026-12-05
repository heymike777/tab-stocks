/**
 * @format
 */

import './polyfill';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { startAndroidFirebase } from './firebaseRuntime';

startAndroidFirebase();
AppRegistry.registerComponent(appName, () => App);
