/**
 * @format
 */

import './polyfill';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { startFirebase } from './firebaseRuntime';

startFirebase();
AppRegistry.registerComponent(appName, () => App);
