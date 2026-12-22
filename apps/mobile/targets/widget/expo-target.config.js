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
    // The flat, crisp look (ADR 0073): white or near-black, like Apple's own widgets.
    surface: { light: '#FFFFFF', dark: '#1C1C1E' },
    tile: { light: '#F2F2F7', dark: '#2C2C2E' },
    ink: { light: '#111114', dark: '#FFFFFF' },
    ink2: { light: '#6E6E73', dark: '#98989F' },
  },
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
});
