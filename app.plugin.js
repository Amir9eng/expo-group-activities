// Expo config plugin: adds the Group Activities (SharePlay) entitlement during `expo prebuild`.
// Usage in app.json:  "plugins": ["expo-group-activities"]
const { createRunOncePlugin, withEntitlementsPlist } = require('expo/config-plugins');

const pkg = require('./package.json');

const withGroupActivities = (config) =>
  withEntitlementsPlist(config, (cfg) => {
    cfg.modResults['com.apple.developer.group-session'] = true;
    return cfg;
  });

module.exports = createRunOncePlugin(withGroupActivities, pkg.name, pkg.version);
