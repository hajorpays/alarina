/** The phone app is installed from the stores; installing is a web-build thing (see pwa.web.ts). */
export type InstallKind = 'prompt' | 'apple' | null;

export function useInstallKind(): InstallKind {
  return null;
}

export async function promptInstall(): Promise<void> {}
