// The version of the installed desktop app (e.g. "1.0.15"). The desktop release script bakes it in at build time
// (NEXT_PUBLIC_APP_VERSION). On the plain website it is not set, so no version line is shown.
export function appVersionLabel(version: string | undefined = process.env.NEXT_PUBLIC_APP_VERSION): string {
  const v = (version ?? '').trim();
  return v ? `PTMS Admin ${v}` : '';
}
