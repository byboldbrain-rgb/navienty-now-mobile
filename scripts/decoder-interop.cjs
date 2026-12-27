// query-string 7 expects a callable CommonJS decoder. The patched decoder
// exposes an ES module default on Node and Metro.
const fs = require('node:fs');
const file = require.resolve('query-string', { paths: [require.resolve('expo-router')] });
const before = "const decodeComponent = require('decode-uri-component');";
const after = "const decoderModule = require('decode-uri-component');\nconst decodeComponent = decoderModule.default ?? decoderModule;";
const source = fs.readFileSync(file,'utf8');
if (source.includes(before)) fs.writeFileSync(file,source.replace(before,after));
else if (!source.includes(after)) throw Error('Review query-string decoder compatibility');
