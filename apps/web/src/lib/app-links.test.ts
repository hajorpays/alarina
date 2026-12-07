import { describe, expect, it } from 'vitest';
import { androidAssetLinks, appleAssociation } from './app-links';

describe('app link association files', () => {
  it('stay off until real identifiers are configured', () => {
    expect(appleAssociation(undefined)).toBeNull();
    expect(appleAssociation('not-a-team')).toBeNull();
    expect(androidAssetLinks(undefined)).toBeNull();
    expect(androidAssetLinks('12:34')).toBeNull();
  });

  it('name only the app and the link paths it opens', () => {
    const apple = appleAssociation('ABCDE12345')!;
    expect(apple.applinks.details[0]).toEqual({
      appIDs: ['ABCDE12345.ng.alarina.app'],
      components: ['/i/*', '/c/*', '/p/*', '/r/*', '/f/*'].map((p) => ({ '/': p })),
    });
    const fp = Array.from({ length: 32 }, () => 'ab').join(':');
    expect(androidAssetLinks(` ${fp} `)![0]!.target).toEqual({
      namespace: 'android_app',
      package_name: 'ng.alarina.app',
      sha256_cert_fingerprints: [fp.toUpperCase()],
    });
  });
});
