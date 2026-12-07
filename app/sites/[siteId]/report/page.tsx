'use client';

import { ArrowLeft, Printer, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PageContainer } from '@/components/page-layout';
import { PortalShell } from '@/components/portal-shell';
import { ProtectedPortal } from '@/components/protected-portal';
import { Button } from '@/components/ui/button';
import { ApiRequestError } from '@/lib/authenticated-api';
import { addDays } from '@/lib/checkpoint-scans';
import { canViewIncidents, canViewSos } from '@/lib/dashboard';
import { managementApi } from '@/lib/management-api';
import { reportDayLabel, reportTime, rowsOnDay } from '@/lib/ops-report';
import type {
  CheckpointScan,
  DobEntry,
  Incident,
  RoundsDayMissed,
  Site,
  SosAlertEntry,
  VisitorLogEntry,
  VoluntaryObservationReportEntry,
} from '@/lib/ptms-api';
import { useSession } from '@/lib/session-provider';

// Printable operations report for one Site and one day: successful
// checkpoints (with a small selfie each), missed checkpoints, SOS, the Daily
// Occurrence Book and Reports (incidents, visitors, voluntary observations).
// Each part loads on its own, so one that fails or is not allowed for the
// role says so in place and never blocks the rest. The selfie links are
// short-lived signed URLs (about 5 minutes): "Refresh" fetches fresh ones
// right before printing.
type Part<T> =
  | { kind: 'loading' }
  | { kind: 'skipped'; reason: string }
  | { kind: 'error'; message: string }
  | { kind: 'loaded'; data: T };

const SCAN_PAGE = 100;
const MAX_SCAN_PAGES = 20; // 2,000 taps in one day is far beyond any real Site

function failure(reason: unknown): { kind: 'error'; message: string } {
  return { kind: 'error', message: reason instanceof ApiRequestError ? reason.message : 'This part could not be loaded.' };
}

export default function SiteReportPage() {
  const params = useParams<{ siteId: string }>();
  const siteId = Number(params.siteId);
  const session = useSession();
  const role = session.user?.role ?? null;

  const [site, setSite] = useState<Site | null>(null);
  const [day, setDay] = useState('');
  const [timezone, setTimezone] = useState('Asia/Manila');
  const [scans, setScans] = useState<Part<CheckpointScan[]>>({ kind: 'loading' });
  const [missed, setMissed] = useState<Part<RoundsDayMissed[]>>({ kind: 'loading' });
  const [sos, setSos] = useState<Part<SosAlertEntry[]>>({ kind: 'loading' });
  const [dob, setDob] = useState<Part<DobEntry[]>>({ kind: 'loading' });
  const [incidents, setIncidents] = useState<Part<Incident[]>>({ kind: 'loading' });
  const [visitors, setVisitors] = useState<Part<VisitorLogEntry[]>>({ kind: 'loading' });
  const [observations, setObservations] = useState<Part<VoluntaryObservationReportEntry[]>>({ kind: 'loading' });
  const [generatedAt, setGeneratedAt] = useState('');
  // The first load discovers the day (the server's "today"); do not load a second time just because it was filled in.
  const loadedDay = useRef('');
  const timezoneRef = useRef('Asia/Manila');

  const load = useCallback(async () => {
    if (session.status !== 'authenticated' || !Number.isFinite(siteId)) return;
    const api = session.api;
    setScans({ kind: 'loading' }); setMissed({ kind: 'loading' }); setSos({ kind: 'loading' }); setDob({ kind: 'loading' });
    setIncidents({ kind: 'loading' }); setVisitors({ kind: 'loading' }); setObservations({ kind: 'loading' });

    // The history call also tells us the organization's "today" and timezone when no day is chosen yet.
    let tz = timezoneRef.current;
    let theDay = day;
    try {
      const history = await managementApi.roundsHistory(api, siteId, theDay ? { date: theDay } : {});
      theDay = history.date;
      tz = history.timezone || tz;
      loadedDay.current = theDay;
      setDay(theDay);
      timezoneRef.current = tz;
      setTimezone(tz);
      setMissed({ kind: 'loaded', data: history.missed });
    } catch (reason) {
      setMissed(failure(reason));
      return;
    }

    void managementApi.getSite(api, siteId).then(setSite).catch(() => undefined);

    const jobs: Promise<void>[] = [];
    jobs.push((async () => {
      try {
        const all: CheckpointScan[] = [];
        for (let page = 0; page < MAX_SCAN_PAGES; page += 1) {
          const result = await managementApi.listCheckpointScans(api, siteId, {
            from: theDay, to: theDay, limit: SCAN_PAGE, offset: page * SCAN_PAGE,
          });
          all.push(...result.items);
          if (all.length >= result.total || result.items.length === 0) break;
        }
        // Printed oldest first so the page reads like the patrol itself.
        all.sort((a, b) => new Date(a.visited_at).getTime() - new Date(b.visited_at).getTime());
        setScans({ kind: 'loaded', data: all });
      } catch (reason) { setScans(failure(reason)); }
    })());
    jobs.push(managementApi.listDailyOccurrenceBook(api, siteId)
      .then((rows) => setDob({ kind: 'loaded', data: rowsOnDay(rows, theDay, tz, (r) => r.occurred_at) }))
      .catch((reason) => setDob(failure(reason))));
    jobs.push(managementApi.listVisitorLogs(api, siteId)
      .then((rows) => setVisitors({ kind: 'loaded', data: rowsOnDay(rows, theDay, tz, (r) => r.occurred_at) }))
      .catch((reason) => setVisitors(failure(reason))));
    jobs.push(managementApi.listVoluntaryObservationReports(api, siteId)
      .then((rows) => setObservations({ kind: 'loaded', data: rowsOnDay(rows, theDay, tz, (r) => r.occurred_at) }))
      .catch((reason) => setObservations(failure(reason))));
    if (role && canViewSos(role)) {
      jobs.push(managementApi.listSosAlerts(api)
        .then((rows) => setSos({ kind: 'loaded', data: rowsOnDay(rows.filter((a) => a.site_id === siteId), theDay, tz, (r) => r.triggered_at) }))
        .catch((reason) => setSos(failure(reason))));
    } else setSos({ kind: 'skipped', reason: 'Your role cannot view SOS alerts.' });
    if (role && canViewIncidents(role)) {
      jobs.push(managementApi.listIncidents(api)
        .then((rows) => setIncidents({ kind: 'loaded', data: rowsOnDay(rows.filter((i) => i.site_id === siteId), theDay, tz, (r) => r.occurred_at) }))
        .catch((reason) => setIncidents(failure(reason))));
    } else setIncidents({ kind: 'skipped', reason: 'Your role cannot view incidents.' });
    await Promise.all(jobs);
    setGeneratedAt(new Date().toLocaleString(undefined, { timeZone: tz }));
  }, [session.status, session.api, siteId, role, day]);

  useEffect(() => { if (day && day === loadedDay.current) return; void load(); }, [load, day]);

  const scanList = scans.kind === 'loaded' ? scans.data : [];
  const lateList = scanList.filter((s) => s.is_late);
  const lateCount = lateList.length;
  // Same taps as above, listed again on their own: tapped successfully, but after the allowed time.
  const latePart: Part<CheckpointScan[]> = scans.kind === 'loaded' ? { kind: 'loaded', data: lateList } : scans;
  const missedList = missed.kind === 'loaded' ? missed.data : [];

  return (
    <ProtectedPortal>
      <PortalShell active="sites" siteName={site?.name}>
        <PageContainer>
          <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
            <Link href={`/sites/${siteId}?tab=reports`} className="inline-flex items-center gap-2 text-sm font-bold text-muted-foreground hover:text-foreground">
              <ArrowLeft className="size-4" /> Back to Site
            </Link>
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-xs font-bold">
                Day
                <input
                  type="date"
                  className="h-10 rounded-lg border bg-background px-3 text-sm font-normal"
                  value={day}
                  onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) setDay(e.target.value); }}
                />
              </label>
              <Button variant="outline" disabled={!day} onClick={() => setDay(addDays(day, -1))}>Previous day</Button>
              <Button variant="outline" onClick={() => void load()}><RefreshCw /> Refresh</Button>
              <Button onClick={() => window.print()}><Printer /> Print</Button>
            </div>
          </div>

          <article className="space-y-6 print:space-y-4 print:text-[11px]">
            <header className="border-b pb-3">
              <p className="text-xs font-bold uppercase tracking-[.14em] text-[#e86405]">GPTMS · Operations report</p>
              <h1 className="text-2xl font-black print:text-xl">{site?.name ?? 'Site'}</h1>
              <p className="text-sm text-muted-foreground">
                {day ? reportDayLabel(day) : 'Loading…'} · times in {timezone}
                {generatedAt ? ` · generated ${generatedAt}` : ''}
              </p>
              <p className="mt-2 text-sm">
                <b>{scanList.length}</b> successful checkpoint{scanList.length === 1 ? '' : 's'}
                {lateCount > 0 && <> ({lateCount} late)</>} ·{' '}
                <b>{missedList.length}</b> missed ·{' '}
                <b>{sos.kind === 'loaded' ? sos.data.length : '–'}</b> SOS
              </p>
            </header>

            <Block title="Successful checkpoints" part={scans} empty="No checkpoint was tapped on this day.">
              {(rows) => (
                <table className="w-full border-collapse text-left text-sm print:text-[11px]">
                  <thead><tr className="border-b text-xs uppercase text-muted-foreground">
                    <th className="w-16 py-1 pr-2">Selfie</th><th className="pr-2">Time</th><th className="pr-2">Checkpoint</th>
                    <th className="pr-2">Round</th><th className="pr-2">Guard</th><th>Remarks</th>
                  </tr></thead>
                  <tbody>
                    {rows.map((scan) => (
                      <tr key={scan.id} className={`break-inside-avoid border-b align-top ${scan.is_late ? 'bg-[#fbf0d9] print:bg-transparent' : ''}`}>
                        <td className="py-1 pr-2">
                          {scan.photo_view_url ? (
                            // Small on purpose: this is a printed log, not a gallery.
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={scan.photo_view_url} alt={`Selfie at ${scan.checkpoint_name}`} loading="eager" className="size-14 rounded object-cover print:size-12" />
                          ) : <span className="text-xs text-muted-foreground">No photo</span>}
                        </td>
                        <td className="whitespace-nowrap pr-2">{reportTime(scan.visited_at, timezone)}{scan.is_late && <b className="ml-1 text-[#c43c31]">LATE</b>}</td>
                        <td className="pr-2 font-bold">{scan.checkpoint_name}</td>
                        <td className="pr-2">{scan.round_name ?? '—'}</td>
                        <td className="pr-2">{scan.personnel_name ?? scan.oic_name ?? '—'}</td>
                        <td>{scan.remarks ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Block>

            <Block title="Late checkpoints (tapped, but late)" part={latePart} empty="No late tap on this day.">
              {(rows) => (
                <ul className="space-y-1 text-sm print:text-[11px]">
                  {rows.map((scan) => (
                    <li key={scan.id} className="flex break-inside-avoid items-center gap-2 border-b py-1">
                      {scan.photo_view_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={scan.photo_view_url} alt={`Selfie at ${scan.checkpoint_name}`} className="size-10 rounded object-cover" />
                      )}
                      <span>
                        <b>{reportTime(scan.visited_at, timezone)}</b> · {scan.checkpoint_name} · {scan.round_name ?? '—'} · {scan.personnel_name ?? scan.oic_name ?? '—'}
                        {scan.remarks ? ` · ${scan.remarks}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Block>

            <Block title="Missed checkpoints" part={missed} empty="No missed checkpoint on this day.">
              {(rows) => (
                <table className="w-full border-collapse text-left text-sm print:text-[11px]">
                  <thead><tr className="border-b text-xs uppercase text-muted-foreground">
                    <th className="py-1 pr-2">Time</th><th className="pr-2">Checkpoint</th><th className="pr-2">Round</th><th className="pr-2">Status</th><th>Reason</th>
                  </tr></thead>
                  <tbody>
                    {rows.map((m) => (
                      <tr key={m.id} className="break-inside-avoid border-b align-top">
                        <td className="whitespace-nowrap py-1 pr-2">{reportTime(m.missed_at, timezone)}</td>
                        <td className="pr-2 font-bold">{m.checkpoint_name}{m.is_spot ? ' (Spot)' : ''}</td>
                        <td className="pr-2">{m.round_name ?? '—'}</td>
                        <td className="pr-2">{m.state === 'open' ? 'Not caught up' : m.state === 'caught_up' ? 'Caught up' : 'Catch-up planned'}</td>
                        <td>{m.late_reason ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Block>

            <Block title="SOS" part={sos} empty="No SOS on this day.">
              {(rows) => (
                <ul className="space-y-1 text-sm print:text-[11px]">
                  {rows.map((a) => (
                    <li key={a.id} className="break-inside-avoid border-b py-1">
                      <b>{reportTime(a.triggered_at, timezone)}</b> · {a.personnel_name ?? 'Unknown guard'} · <b>{a.status}</b>
                      {a.acknowledged_by_name ? ` · acknowledged by ${a.acknowledged_by_name}` : ''}
                      {a.cancel_reason ? ` · cancelled: ${a.cancel_reason}` : ''}
                      {a.resolution_note ? ` · note: ${a.resolution_note}` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </Block>

            <Block title="Daily Occurrence Book (DOB)" part={dob} empty="No DOB entry on this day.">
              {(rows) => (
                <ul className="space-y-1 text-sm print:text-[11px]">
                  {rows.map((e) => (
                    <li key={e.id} className="break-inside-avoid border-b py-1">
                      <b className="mr-2">{reportTime(e.occurred_at, timezone)}</b>
                      <span className="whitespace-pre-wrap">{e.entry_text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Block>

            <h2 className="border-b-2 pb-1 text-lg font-black">Reports</h2>
            <Block title="Incidents" part={incidents} empty="No incident on this day." sub>
              {(rows) => (
                <ul className="space-y-1 text-sm print:text-[11px]">
                  {rows.map((i) => (
                    <li key={i.id} className="flex break-inside-avoid items-start gap-2 border-b py-1">
                      {i.photo_view_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={i.photo_view_url} alt="" className="size-12 rounded object-cover" />
                      )}
                      <span><b>{reportTime(i.occurred_at, timezone)}</b> · {i.title} · {i.severity} · {i.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Block>
            <Block title="Visitors" part={visitors} empty="No visitor logged on this day." sub>
              {(rows) => (
                <ul className="space-y-1 text-sm print:text-[11px]">
                  {rows.map((v) => (
                    <li key={v.id} className="flex break-inside-avoid items-start gap-2 border-b py-1">
                      {v.photo_view_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={v.photo_view_url} alt="" className="size-12 rounded object-cover" />
                      )}
                      <span>
                        <b>{reportTime(v.occurred_at, timezone)}</b> · {v.visitor_name} → {v.host_name} · {v.purpose}
                        {v.valid_id_checked ? ' · ID checked' : ' · ID not checked'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Block>
            <Block title="Voluntary observation reports" part={observations} empty="No voluntary observation on this day." sub>
              {(rows) => (
                <ul className="space-y-1 text-sm print:text-[11px]">
                  {rows.map((o) => (
                    <li key={o.id} className="flex break-inside-avoid items-start gap-2 border-b py-1">
                      {o.photo_view_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={o.photo_view_url} alt="" className="size-12 rounded object-cover" />
                      )}
                      <span><b>{reportTime(o.occurred_at, timezone)}</b> · {o.remarks ?? 'No remarks'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Block>
          </article>
        </PageContainer>
      </PortalShell>
    </ProtectedPortal>
  );
}

function Block<T extends unknown[]>({
  title, part, empty, sub = false, children,
}: {
  title: string;
  part: Part<T>;
  empty: string;
  sub?: boolean;
  children: (rows: T) => React.ReactNode;
}) {
  const Heading = sub ? 'h3' : 'h2';
  return (
    <section className="space-y-2">
      <Heading className={sub ? 'font-bold' : 'border-b-2 pb-1 text-lg font-black'}>
        {title}{part.kind === 'loaded' ? ` (${part.data.length})` : ''}
      </Heading>
      {part.kind === 'loading' && <p className="text-sm text-muted-foreground">Loading…</p>}
      {part.kind === 'skipped' && <p className="text-sm text-muted-foreground">{part.reason}</p>}
      {part.kind === 'error' && <p className="text-sm text-destructive">{part.message}</p>}
      {part.kind === 'loaded' && (part.data.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : children(part.data))}
    </section>
  );
}
