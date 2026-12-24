/** The native app's identifiers and the link paths it opens (ADR 0050). Mirrors apps/mobile/app.config.ts. */
export const APP_ID = 'ng.alarina.app';
export const APP_LINK_PATHS = ['/i/*', '/c/*', '/p/*', '/r/*', '/f/*'];

/** Apple's association file, or null until APPLE_TEAM_ID is set. */
export function appleAssociation(teamId: string | null | undefined) {
  if (!teamId || !/^[A-Z0-9]{10}$/.test(teamId)) return null;
  const appID = `${teamId}.${APP_ID}`;
  return {
    applinks: {
      apps: [],
      details: [
        { appIDs: [appID], components: APP_LINK_PATHS.map((p) => ({ '/': p })) },
        { appID, paths: APP_LINK_PATHS },
      ],
    },
  };
}

/** Android's asset links, or null until ANDROID_CERT_SHA256 (comma-separated) is set. */
export function androidAssetLinks(fingerprints: string | null | undefined) {
  const list = (fingerprints ?? '')
    .split(',')
    .map((f) => f.trim().toUpperCase())
    .filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  if (!list.length) return null;
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: APP_ID, sha256_cert_fingerprints: list },
    },
  ];
}
