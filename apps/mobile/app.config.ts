import type { ConfigContext, ExpoConfig } from 'expo/config';
import { AndroidConfig, withStringsXml } from 'expo/config-plugins';

/**
 * What people see under the icon. The native project is named plainly ("Alarina" in app.json),
 * because build tools turn accented names into different ASCII names and then can't find the
 * app's own Xcode target. iOS shows this through CFBundleDisplayName; Android through app_name.
 */
const DISPLAY_NAME = 'MyAlárinà';

function withDisplayName(config: ExpoConfig): ExpoConfig {
  return withStringsXml(config, (c) => {
    c.modResults = AndroidConfig.Strings.setStringItem(
      [{ $: { name: 'app_name', translatable: 'false' }, _: DISPLAY_NAME }],
      c.modResults,
    );
    return c;
  });
}

/** Link paths the app opens itself: invite, circle, pass, referral and friend-code links. */
const APP_LINK_PATHS = ['/i/', '/c/', '/p/', '/r/', '/f/'];

/**
 * app.json plus verified links (ADR 0050). When the web address is https (staging, production),
 * iOS Universal Links and Android App Links let a tapped invite/circle/pass link open MyAlárinà
 * directly, proven by the files the website serves under /.well-known. Another app can't claim
 * them, unlike the `alarina://` scheme, so a link's token goes only to this app.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const web = process.env.EXPO_PUBLIC_WEB_URL;
  const host = web?.startsWith('https://') ? new URL(web).host : null;
  if (!host) return withDisplayName(config as ExpoConfig);
  return withDisplayName({
    ...config,
    ios: { ...config.ios, associatedDomains: [`applinks:${host}`] },
    android: {
      ...config.android,
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: APP_LINK_PATHS.map((pathPrefix) => ({ scheme: 'https', host, pathPrefix })),
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
  } as ExpoConfig);
};
