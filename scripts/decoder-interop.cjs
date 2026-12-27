// query-string 7 expects a callable CommonJS decoder. The patched decoder
// exposes an ES module default on Node and Metro.
const fs = require('node:fs');
const file = require.resolve('query-string', { paths: [require.resolve('expo-router')] });
const before = "const decodeComponent = require('decode-uri-component');";
const after = "const decoderModule = require('decode-uri-component');\nconst decodeComponent = decoderModule.default ?? decoderModule;";
const source = fs.readFileSync(file,'utf8');
if (source.includes(before)) fs.writeFileSync(file,source.replace(before,after));
else if (!source.includes(after)) throw Error('Review query-string decoder compatibility');

// domutils 4 moved isTag to domhandler, already a dependency of css-select 5.
const path = require('node:path');
const entry = require.resolve('css-select',{paths:[require.resolve('react-native-svg')]});
for (const [target, from, to] of [
  [entry, 'var DomUtils = __importStar(require("domutils"));',
    'var DomUtils = Object.assign({}, require("domutils"), {isTag: require("domhandler").isTag});'],
  [path.join(path.dirname(entry),'esm/index.js'), 'import * as DomUtils from "domutils";',
    'import * as utils from "domutils";\nimport {isTag} from "domhandler";\nconst DomUtils = {...utils, isTag};'],
]) {
  const code = fs.readFileSync(target,'utf8');
  if (code.includes(from)) fs.writeFileSync(target,code.replace(from,to));
  else if (!code.includes(to)) throw Error('Review css-select DOM compatibility');
}
