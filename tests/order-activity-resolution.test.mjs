import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const { resolve } = require('metro-resolver');
const { sourceExts } = require('expo/metro-config').getDefaultConfig(process.cwd()).resolver;

for (const platform of ['ios','android']) {
  test('Metro resolves order tracking on ' + platform, () => {
    const result = resolve({
      originModulePath: path.resolve('src/app/order-success.tsx'),
      sourceExts, preferNativePlatform:true, mainFields:[], assetExts:new Set(),
      getPackageForModule: () => null,
      fileSystemLookup: p => fs.existsSync(p) ? {exists:true,type:'f',realPath:p} : {exists:false},
    }, '../services/order-live', platform);
    assert.equal(path.basename(result.filePath), platform === 'ios' ? 'order-live.ios.tsx' : 'order-live.tsx');
  });
}
