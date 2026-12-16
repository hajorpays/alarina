/**
 * The MyAlárinà home- and lock-screen widget (ADR 0035). Discreet by design: counts only, never a
 * member's name or photo (CLAUDE.md §6.12). The app writes a small snapshot to the shared App
 * Group (src/lib/widget.ios.ts) and the widget reads it.
 *
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = (config) => ({
  type: 'widget',
  name: 'AlarinaWidget',
  displayName: 'MyAlárinà',
  icon: '../../assets/images/icon.png',
  deploymentTarget: '17.0',
  colors: {
    $widgetBackground: '#F2454B',
    $accent: '#F2454B',
    coralLight: '#FF8A6B',
    coralDeep: '#F2454B',
    coralNight: { light: '#E0353C', dark: '#B8262E' },
  },
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
});
