// "A new version is available" check. The deployed build writes /version.json ({ id }); the running page
// was built with the same id baked in (NEXT_PUBLIC_BUILD_ID). A different id means a newer deploy.
export const BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID ?? '';

/** True only when both ids are known and differ (dev builds and failed lookups never show the banner). */
export function isNewerBuild(running: string, latest: string | null | undefined): boolean {
  if (!running || !latest) return false;
  return running !== latest;
}

export function parseBuildId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const id = (payload as { id?: unknown }).id;
  return typeof id === 'string' && id.length > 0 && id.length <= 80 ? id : null;
}
