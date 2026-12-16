'use client';
import {
  AlertTriangle,
  Building2,
  Clock,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ProtectedPortal } from '@/components/protected-portal';
import { PortalShell } from '@/components/portal-shell';
import { DashboardOverview } from '@/components/dashboard-overview';
import { PageContainer, PageHeader } from '@/components/page-layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { ApiRequestError } from '@/lib/authenticated-api';
import { canViewSitesOverview, deviceOnlineStatus } from '@/lib/dashboard';
import { managementApi } from '@/lib/management-api';
import type { RoundStatus, Site, SiteDevice, UserRole } from '@/lib/ptms-api';
import { useSession } from '@/lib/session-provider';

// P2 Dashboard redesign (branch feat/admin-oic-management) — replaces
// the P1 Dashboard's abstract org-wide counts (Sites/Personnel/Incidents
// cards) with one big, plain-language status card PER accessible Site —
// patrol status/next due, missed today, active SOS, incidents today,
// current OIC, and device presence — matching what an admin actually
// needs to see "at a glance" for the Site(s) they run, not a directory.
// Each metric loads independently per Site (same "one failing widget
// never blocks the others" convention as the Reports tab); a metric a
// role can't see shows a plain "not available to your role" note
// instead of a blocking error.
type Widget<T> =
  | { kind: 'skipped'; reason: string }
  | { kind: 'loading' }
  | { kind: 'loaded'; data: T }
  | { kind: 'error'; message: string };

function errorMessage(reason: unknown): string {
  return reason instanceof ApiRequestError ? reason.message : 'This could not be loaded.';
}

const AUTO_REFRESH_MS = 30_000;
const SITE_CHOICE_KEY = 'ptms-ops-site';

export default function DashboardPage() {
  const session = useSession();
  const role = session.user?.role ?? null;

  const [sites, setSites] = useState<Widget<Site[]>>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  // Keep the tiles (and whichever detail is open) on screen while a refresh reloads the Site list.
  const knownSites = useRef<Site[]>([]);
  if (sites.kind === 'loaded') knownSites.current = sites.data;
  // Which Site the page shows: '' = All Sites. Remembered on this computer.
  const [siteChoice, setSiteChoice] = useState('');
  useEffect(() => {
    const saved = window.localStorage.getItem(SITE_CHOICE_KEY);
    if (saved) setSiteChoice(saved);
  }, []);
  function chooseSite(value: string) {
    setSiteChoice(value);
    if (value) window.localStorage.setItem(SITE_CHOICE_KEY, value);
    else window.localStorage.removeItem(SITE_CHOICE_KEY);
  }
  // A remembered Site that is no longer in the list (removed, or another account) falls back to All Sites.
  const chosenSite = knownSites.current.find((site) => String(site.id) === siteChoice) ?? null;
  // Stable identity: the overview reloads its numbers whenever this array changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shownSites = useMemo(() => (chosenSite ? [chosenSite] : knownSites.current), [sites, siteChoice]);

  const load = useCallback(async () => {
    if (!role || !canViewSitesOverview(role)) {
      setSites({ kind: 'skipped', reason: 'Your role does not include the Sites overview.' });
      return;
    }
    // Keep showing the current data during a refresh (no flicker).
    setSites((current) => (current.kind === 'loaded' ? current : { kind: 'loading' }));
    try {
      setSites({ kind: 'loaded', data: await managementApi.listSites(session.api) });
    } catch (reason) {
      setSites({ kind: 'error', message: errorMessage(reason) });
    }
  }, [role, session.api]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshKey((k) => k + 1);
    setRefreshing(false);
  }, [load]);

  useEffect(() => {
    if (session.status !== 'authenticated') return;
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.status]);

  // Auto-refresh while the page is open and visible: every 30 seconds, and
  // right away when the tab comes back into view. Paused in a hidden tab.
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  useEffect(() => {
    if (!refreshing && refreshKey > 0) setUpdatedAt(new Date());
  }, [refreshing, refreshKey]);
  useEffect(() => {
    if (session.status !== 'authenticated') return;
    const tick = () => { if (!document.hidden) void refresh(); };
    const timer = window.setInterval(tick, AUTO_REFRESH_MS);
    const onVisible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [session.status, refresh]);

  return (
    <ProtectedPortal>
      <PortalShell active="dashboard">
        <PageContainer>
          <PageHeader
            eyebrow="Right now"
            title="Operations"
            subtitle={updatedAt ? `How your Sites are doing. Updates on its own every 30 seconds · last ${updatedAt.toLocaleTimeString()}` : 'How your Sites are doing. Updates on its own every 30 seconds.'}
            actions={(
              <Button variant="outline" onClick={() => void refresh()} disabled={refreshing}>
                <RefreshCw className={refreshing ? 'animate-spin' : ''} />
                {refreshing ? 'Refreshing…' : 'Refresh'}
              </Button>
            )}
          />

          {knownSites.current.length > 1 && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <label htmlFor="ops-site" className="text-sm font-bold">Site</label>
              <select
                id="ops-site"
                className="h-10 min-w-64 rounded-lg border bg-background px-3 text-sm font-bold"
                value={chosenSite ? String(chosenSite.id) : ''}
                onChange={(event) => chooseSite(event.target.value)}
              >
                <option value="">All Sites ({knownSites.current.length})</option>
                {knownSites.current.map((site) => <option key={site.id} value={String(site.id)}>{site.name}</option>)}
              </select>
              {chosenSite && <span className="text-xs text-muted-foreground">The numbers below are for this Site only.</span>}
            </div>
          )}

          {shownSites.length > 0 && <DashboardOverview refreshKey={refreshKey} sites={shownSites} />}

          <div className="space-y-6">
            {sites.kind === 'skipped' && <SkippedCard reason={sites.reason} />}
            {sites.kind === 'loading' && <p className="text-sm text-muted-foreground">Loading…</p>}
            {sites.kind === 'error' && <Failed message={sites.message} />}
            {sites.kind === 'loaded' && sites.data.length === 0 && (
              <p className="text-sm text-muted-foreground">You have no Sites yet. Ask the Owner or Engineer to give you access.</p>
            )}
            {sites.kind === 'loaded' && sites.data.filter((site) => !chosenSite || site.id === chosenSite.id).map((site) => (
              <SiteStatusCard key={site.id} site={site} role={role} refreshKey={refreshKey} />
            ))}
          </div>
        </PageContainer>
      </PortalShell>
    </ProtectedPortal>
  );
}

function SkippedCard({ reason }: { reason: string }) {
  return (
    <Empty className="rounded-2xl border border-dashed py-8">
      <EmptyMedia variant="icon"><Lock className="size-4" /></EmptyMedia>
      <EmptyContent>
        <EmptyTitle>Unavailable for this role</EmptyTitle>
        <EmptyDescription>{reason}</EmptyDescription>
      </EmptyContent>
    </Empty>
  );
}

function Failed({ message }: { message: string }) {
  return (
    <p role="alert" className="flex gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-100">
      <AlertTriangle className="size-4 shrink-0" />
      {message}
    </p>
  );
}

function SiteStatusCard({ site, role, refreshKey }: { site: Site; role: UserRole | null; refreshKey: number }) {
  const session = useSession();

  const [roundStatus, setRoundStatus] = useState<Widget<RoundStatus>>({ kind: 'loading' });
  const [devices, setDevices] = useState<Widget<SiteDevice[]>>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    const siteId = site.id;

    managementApi.getRoundStatus(session.api, siteId)
      .then((data) => { if (active) setRoundStatus({ kind: 'loaded', data }); })
      .catch((reason) => { if (active) setRoundStatus({ kind: 'error', message: errorMessage(reason) }); });

    managementApi.listDevices(session.api, siteId)
      .then((data) => { if (active) setDevices({ kind: 'loaded', data }); })
      .catch((reason) => { if (active) setDevices({ kind: 'error', message: errorMessage(reason) }); });

    return () => { active = false; };
  }, [session.api, site.id, role, refreshKey]);

  const activeDevices = devices.kind === 'loaded' ? devices.data.filter((d) => d.is_active) : [];
  const mostRecentDeviceActivity = activeDevices
    .map((d) => d.last_seen_at)
    .filter((v): v is string => v !== null)
    .sort()
    .at(-1) ?? null;
  const onlineDeviceCount = activeDevices.filter((d) => deviceOnlineStatus(d.last_seen_at).online).length;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="size-4 text-[#f36f0a]" />
            <Link href={`/sites/${site.id}`} className="hover:underline">{site.name}</Link>
          </CardTitle>
          <Badge variant={site.status === 'active' ? 'secondary' : 'outline'}>{site.status === 'active' ? 'Active' : 'Inactive'}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4 sm:grid-cols-2">
          <Tile
            icon={ShieldCheck}
            label="Patrols"
            value={site.patrol_operations_active ? 'On' : 'Off'}
            valueClassName={site.patrol_operations_active ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}
            detail={
              roundStatus.kind === 'loaded'
                ? roundStatus.data.nextDueAt
                  ? `Next due ${new Date(roundStatus.data.nextDueAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
                  : 'No patrol scheduled'
                : roundStatus.kind === 'loading' ? 'Loading…' : null
            }
          />
          <Tile
            icon={Smartphone}
            label="Guard phones"
            value={devices.kind === 'loaded' ? `${onlineDeviceCount} of ${activeDevices.length} online` : devices.kind === 'loading' ? '…' : '—'}
            valueClassName={devices.kind === 'loaded' && onlineDeviceCount > 0 ? 'text-emerald-700 dark:text-emerald-400' : undefined}
            detail={devices.kind === 'loaded' ? deviceOnlineStatus(mostRecentDeviceActivity).label : undefined}
            error={devices.kind === 'error' ? devices.message : undefined}
          />
        </div>
      </CardContent>
    </Card>
  );
}

function Tile({ icon: Icon, label, value, detail, valueClassName, skipped, error }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  detail?: string | null;
  valueClassName?: string;
  skipped?: string;
  error?: string;
}) {
  return (
    <div className="rounded-xl border p-3">
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
        <Icon className="size-3.5" />
        {label}
      </p>
      {skipped ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3" />{skipped}</p>
      ) : error ? (
        <p className="mt-1 flex items-center gap-1 text-xs text-red-700 dark:text-red-400"><AlertTriangle className="size-3" />{error}</p>
      ) : (
        <>
          <p className={`mt-1 truncate text-xl font-black ${valueClassName ?? ''}`}>{value}</p>
          {detail && <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground"><Clock className="size-3 shrink-0" />{detail}</p>}
        </>
      )}
    </div>
  );
}
