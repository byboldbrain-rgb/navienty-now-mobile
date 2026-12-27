const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

// SDK 57 uses the Expo tag as Android notification ID. Keep the same
// notification ongoing until a terminal push replaces it, even in background.
module.exports = config => withDangerousMod(config, ['android', async mod => {
  const root = path.dirname(require.resolve('expo-notifications/package.json'));
  const file = path.join(root, 'android/src/main/java/expo/modules/notifications/notifications/model/RemoteNotificationContent.kt');
  const src = fs.readFileSync(file, 'utf8');
  if (src.includes('navientyTracking')) return mod;
  const sticky = 'override val isSticky = notificationData.isSticky';
  const dismiss = 'override val isAutoDismiss = notificationData.autoDismiss';
  if (!src.includes(sticky) || !src.includes(dismiss)) throw Error('Review Expo notification model before upgrading');
  fs.writeFileSync(file, src.replace(dismiss, `private val navientyTracking = body?.optString("type") == "order_status" &&
    body?.optString("status") in setOf("confirmed", "preparing", "out_for_delivery")
  override val isAutoDismiss = notificationData.autoDismiss && !navientyTracking`)
    .replace(sticky, sticky + ' || navientyTracking'));
  return mod;
}]);
