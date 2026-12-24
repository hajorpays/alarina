// Metro for the phone app in this monorepo. Expo's defaults watch the whole workspace; the app
// only needs its own code, packages/shared and node_modules, so the API, the website, the admin
// app, build output and git data are left out. On a busy laptop, scanning them made the dev
// server's file watcher time out ("Failed to start watch mode").
const path = require('node:path');
// Sentry's Expo config is Expo's default plus debug ids, so crash reports map back to our source.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

const config = getSentryExpoConfig(__dirname);
const root = path.resolve(__dirname, '../..');

const escape = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[/\\]+/g, '[/\\\\]');
const skip = ['apps/api', 'apps/web', 'apps/admin', 'apps/mobile/dist', '.git', '.claude', 'coverage'].map(
  (dir) => new RegExp(`^${escape(path.join(root, dir))}([/\\\\].*)?$`),
);

config.resolver.blockList = [...[].concat(config.resolver.blockList ?? []), ...skip];
// And not watched at all: each watched folder gets its own watcher, which must start in time.
const others = ['api', 'web', 'admin'].map((app) => path.join(root, 'apps', app));
config.watchFolders = (config.watchFolders ?? []).filter((dir) => !others.includes(path.resolve(dir)));

module.exports = config;
