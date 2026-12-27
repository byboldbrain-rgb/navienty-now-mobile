import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const packageJson = JSON.parse(
  readFileSync(
    new URL('../package.json', import.meta.url),
    'utf8',
  ),
);

test('Live Activities link Expo UI and enable widget push', () => {
  const { expo } = JSON.parse(readFileSync(new URL('../app.json',import.meta.url),'utf8'));
  assert.ok(packageJson.dependencies['@expo/ui']);
  assert.ok(!packageJson.expo?.autolinking?.ios?.exclude?.includes('@expo/ui'));
  assert.ok(expo.plugins.find(plugin => plugin[0] === 'expo-widgets')?.[1].enablePushNotifications);
});
