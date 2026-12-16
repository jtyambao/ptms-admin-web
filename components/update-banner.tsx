'use client';

import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BUILD_ID, isNewerBuild, parseBuildId } from '@/lib/build-version';

const CHECK_EVERY_MS = 5 * 60_000;

// Tells people who keep PTMS Admin open that a new version was published, and lets them reload on their
// own time ("Later" hides it until yet another version arrives). The installed desktop app updates itself
// and always matches its own /version.json, so the banner never shows there.
export function UpdateBanner() {
  const [latest, setLatest] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    if (!BUILD_ID) return;
    let active = true;
    async function check() {
      if (document.hidden) return;
      try {
        const response = await fetch('/version.json', { cache: 'no-store' });
        if (!response.ok) return;
        const id = parseBuildId(await response.json());
        if (active && id) setLatest(id);
      } catch { /* offline or blocked: try again later */ }
    }
    void check();
    const timer = window.setInterval(() => void check(), CHECK_EVERY_MS);
    const onVisible = () => { if (!document.hidden) void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  if (!isNewerBuild(BUILD_ID, latest) || dismissed === latest) return null;
  return (
    <div className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border border-[#f36f0a] bg-card p-3 shadow-lg" role="status">
      <RefreshCw className="size-5 shrink-0 text-[#e86405]" />
      <p className="flex-1 text-sm"><span className="font-black">A new version of PTMS Admin is ready.</span> Refresh to use it.</p>
      <button className="rounded-lg bg-[#f36f0a] px-3 py-1.5 text-sm font-bold text-white" onClick={() => window.location.reload()} type="button">Refresh</button>
      <button aria-label="Later" className="rounded-lg p-1 text-muted-foreground hover:bg-muted" onClick={() => setDismissed(latest)} type="button"><X className="size-4" /></button>
    </div>
  );
}
