// utils/pushNotifications.js
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { registerPushToken } from './api';

let handlerConfigured = false;

export async function registerForPushNotificationsAsync() {
  if (Platform.OS === 'web') {
    return null;
  }

  // Expo Go (SDK 53+) omits remote notification native modules; standalone/dev builds support them.
  // Check Expo execution environment AND probe native module availability BEFORE requiring
  // 'expo-notifications', because requiring it directly triggers Metro RedBox when missing.
  const execEnv = String(Constants?.executionEnvironment || '').toLowerCase();
  const ownership = String(Constants?.appOwnership || '').toLowerCase();
  if (ownership === 'expo' || execEnv === 'storeclient' || execEnv === 'store_client') {
    return null;
  }

  try {
    const { requireOptionalNativeModule } = require('expo-modules-core');
    if (
      typeof requireOptionalNativeModule === 'function' &&
      !requireOptionalNativeModule('ExpoTopicSubscriptionModule')
    ) {
      return null;
    }

    const Notifications = require('expo-notifications');
    const Device = require('expo-device');

    if (!handlerConfigured && Notifications?.setNotificationHandler) {
      handlerConfigured = true;
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
        }),
      });
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('security_alerts', {
        name: 'VehicleGuard Security Alerts',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 400, 200, 400],
        lightColor: '#DC2626',
        sound: 'default',
        enableVibrate: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }

    if (!Device.isDevice) {
      return null;
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      return null;
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ||
      Constants?.easConfig?.projectId ||
      '3717d551-1dc6-43da-89f3-65dc03c15b1c';

    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    const pushToken = tokenData?.data;
    if (pushToken) {
      await registerPushToken(pushToken).catch(() => {});
    }
    return pushToken || null;
  } catch (err) {
    console.warn('[Push] Registration skipped:', err.message);
    return null;
  }
}
