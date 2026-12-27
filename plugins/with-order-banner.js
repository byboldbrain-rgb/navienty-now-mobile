const { withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

// Keep ActivityKit attributes, deep links, compact island and token handling in Expo.
module.exports = config => withDangerousMod(config, ['ios', async mod => {
  const root = path.dirname(require.resolve('expo-widgets/package.json'));
  const dir = path.join(root, 'ios', 'Widgets');
  const file = path.join(dir, 'WidgetLiveActivity.swift');
  const src = fs.readFileSync(file, 'utf8');
  const anchor = 'if #available(iOS 18.0, *) {\n      LiveActivityBanner(context: context, nodes: nodes)';
  if (!src.includes('NavientyOrderBanner(')) {
    if (!src.includes(anchor)) throw Error('Review Expo Live Activity banner integration');
    fs.writeFileSync(file,src.replace(anchor,
      'if context.state.name == "NavientyOrder" {\n      NavientyOrderBanner(props: context.state.props).activityBackgroundTint(.white)\n    } else ' + anchor));
  }
  fs.copyFileSync(path.join(__dirname, 'NavientyOrderBanner.swift'),path.join(dir,'NavientyOrderBanner.swift'));
  return mod;
}]);
