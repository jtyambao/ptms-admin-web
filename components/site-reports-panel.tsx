'use client';

import { AlertTriangle, BookText, ClipboardList, Eye, ImageOff, Lock, PhoneCall, ShieldAlert, UserCheck, Users } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { ExpandableText, ShowMore, useShowMore } from '@/components/page-layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { ApiRequestError } from '@/lib/authenticated-api';
import { canRespondToSos, canViewIncidents, canViewSos } from '@/lib/dashboard';
import { managementApi } from '@/lib/management-api';
import type {
  DobEntry,
  GovernedMissedCheckpointTap,
  Incident,
  LoneWorkerCheckin,
  MissedCheckpointTap,
  SosAlertEntry,
  VisitorLogEntry,
  VoluntaryObservationReportEntry,
} from '@/lib/ptms-api';
import { dayOfInstant } from '@/lib/ops-report';
import { useSession } from '@/lib/session-provider';

// Reports page (branch release/dry-run-ops) — read-only, per-Site,
// existing backend endpoints only; no new backend routes. Each widget
// loads independently (same pattern as the Dashboard page): a role that
// cannot reach one report, or a report that fails to load, never blocks
// the others. checkpoint visits/scans and a Site-scoped SOS list were
// asked for but do not exist as endpoints on the backend today — both
// are explicitly reported as "no endpoint" rather than silently omitted.
type Widget<T> =
  | { kind: 'skipped'; reason: string }
  | { kind: 'loading' }
  | { kind: 'loaded'; data: T }
  | { kind: 'error'; message: string };

function errorMessage(reason: unknown): string {
  return reason instanceof ApiRequestError ? reason.message : 'This report could not be loaded.';
}

// The Reports page shows ONE day at a time: today by default (in the organization's timezone, the same one
// the API uses), and the person picks any other day. Older records are not mixed into today's lists.
const REPORT_TIMEZONE = 'Asia/Manila';

function todayInReportTimezone(): string {
  return dayOfInstant(new Date().toISOString(), REPORT_TIMEZONE);
}

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function onDay<T>(widget: Widget<T[]>, day: string, pick: (row: T) => string): Widget<T[]> {
  if (widget.kind !== 'loaded') return widget;
  return { kind: 'loaded', data: widget.data.filter((row) => dayOfInstant(pick(row), REPORT_TIMEZONE) === day) };
}

export function SiteReportsPanel({ siteId }: { siteId: number }) {
  const session = useSession();
  const role = session.user?.role ?? null;

  const [incidents, setIncidents] = useState<Widget<Incident[]>>({ kind: 'loading' });
  const [missed, setMissed] = useState<Widget<MissedCheckpointTap[]>>({ kind: 'loading' });
  const [governedMissed, setGovernedMissed] = useState<Widget<GovernedMissedCheckpointTap[]>>({ kind: 'loading' });
  const [visitorLogs, setVisitorLogs] = useState<Widget<VisitorLogEntry[]>>({ kind: 'loading' });
  const [vorReports, setVorReports] = useState<Widget<VoluntaryObservationReportEntry[]>>({ kind: 'loading' });
  const [dob, setDob] = useState<Widget<DobEntry[]>>({ kind: 'loading' });
  const [lastCheckin, setLastCheckin] = useState<Widget<LoneWorkerCheckin | null>>({ kind: 'loading' });
  const [sos, setSos] = useState<Widget<SosAlertEntry[]>>({ kind: 'loading' });
  const [actingOn, setActingOn] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [day, setDay] = useState(todayInReportTimezone);
  const today = todayInReportTimezone();

  const load = useCallback(async () => {
    if (session.status !== 'authenticated') return;

    if (role && canViewIncidents(role)) {
      setIncidents({ kind: 'loading' });
      try {
        const all = await managementApi.listIncidents(session.api);
        setIncidents({ kind: 'loaded', data: all.filter((i) => i.site_id === siteId) });
      } catch (reason) { setIncidents({ kind: 'error', message: errorMessage(reason) }); }
    } else {
      setIncidents({ kind: 'skipped', reason: 'Your role does not have Incident read access.' });
    }

    setMissed({ kind: 'loading' });
    try {
      setMissed({ kind: 'loaded', data: await managementApi.listMissedCheckpoints(session.api, siteId) });
    } catch (reason) { setMissed({ kind: 'error', message: errorMessage(reason) }); }

    setGovernedMissed({ kind: 'loading' });
    try {
      setGovernedMissed({ kind: 'loaded', data: await managementApi.listGovernedMissedCheckpoints(session.api, siteId) });
    } catch (reason) { setGovernedMissed({ kind: 'error', message: errorMessage(reason) }); }

    setVisitorLogs({ kind: 'loading' });
    try {
      setVisitorLogs({ kind: 'loaded', data: await managementApi.listVisitorLogs(session.api, siteId) });
    } catch (reason) { setVisitorLogs({ kind: 'error', message: errorMessage(reason) }); }

    setVorReports({ kind: 'loading' });
    try {
      setVorReports({ kind: 'loaded', data: await managementApi.listVoluntaryObservationReports(session.api, siteId) });
    } catch (reason) { setVorReports({ kind: 'error', message: errorMessage(reason) }); }

    setDob({ kind: 'loading' });
    try {
      setDob({ kind: 'loaded', data: await managementApi.listDailyOccurrenceBook(session.api, siteId) });
    } catch (reason) { setDob({ kind: 'error', message: errorMessage(reason) }); }

    setLastCheckin({ kind: 'loading' });
    try {
      setLastCheckin({ kind: 'loaded', data: await managementApi.getLastLoneWorkerCheckin(session.api, siteId) });
    } catch (reason) { setLastCheckin({ kind: 'error', message: errorMessage(reason) }); }

    if (role && canViewSos(role)) {
      setSos({ kind: 'loading' });
      try {
        const all = await managementApi.listSosAlerts(session.api);
        setSos({ kind: 'loaded', data: all.filter((a) => a.site_id === siteId) });
      } catch (reason) { setSos({ kind: 'error', message: errorMessage(reason) }); }
    } else {
      setSos({ kind: 'skipped', reason: 'SOS alerts are only visible to some roles. Your role does not include them.' });
    }
  }, [role, session.api, session.status, siteId]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // Incident acknowledge/resolve + SOS acknowledge/cancel (P3, branch
  // release/dry-run-ops) — same "one shared action runner, reload the
  // one affected list" shape for both, since both actions are
  // server-side site-scoped already (IncidentsService.transition() /
  // SosService), so a 403 here means the assignment genuinely doesn't
  // cover this Site, not a UI bug to work around.
  async function runIncidentAction(id: number, action: 'acknowledge' | 'resolve') {
    setActingOn(`incident-${id}`); setActionError('');
    try {
      await (action === 'acknowledge' ? managementApi.acknowledgeIncident(session.api, id) : managementApi.resolveIncident(session.api, id));
      const all = await managementApi.listIncidents(session.api);
      setIncidents({ kind: 'loaded', data: all.filter((i) => i.site_id === siteId) });
    } catch (reason) {
      setActionError(errorMessage(reason));
    } finally { setActingOn(null); }
  }

  async function runSosAction(id: number, action: 'acknowledge' | 'cancel') {
    setActingOn(`sos-${id}`); setActionError('');
    try {
      await (action === 'acknowledge' ? managementApi.acknowledgeSos(session.api, id) : managementApi.cancelSos(session.api, id));
      const all = await managementApi.listSosAlerts(session.api);
      setSos({ kind: 'loaded', data: all.filter((a) => a.site_id === siteId) });
    } catch (reason) {
      setActionError(errorMessage(reason));
    } finally { setActingOn(null); }
  }

  return (
    <section className="space-y-6" aria-labelledby="reports-heading">
      <div>
        <p className="text-xs font-bold uppercase tracking-[.14em] text-[#e86405]">View only</p>
        <h2 id="reports-heading" className="mt-1 text-xl font-black">Reports</h2>
        <Link href={`/sites/${siteId}/report`} className="mt-2 inline-flex h-9 items-center rounded-lg border px-3 text-sm font-bold hover:bg-accent">Printable day report</Link>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label htmlFor="reports-day" className="text-sm font-bold">Day</label>
          <Input
            id="reports-day"
            type="date"
            className="h-9 w-44"
            value={day}
            max={today}
            onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) setDay(e.target.value); }}
          />
          <Button size="sm" variant="outline" onClick={() => setDay(shiftDay(day, -1))}>Previous day</Button>
          <Button size="sm" variant="outline" disabled={day >= today} onClick={() => setDay(shiftDay(day, 1))}>Next day</Button>
          <Button size="sm" variant={day === today ? 'secondary' : 'outline'} disabled={day === today} onClick={() => setDay(today)}>Today</Button>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {day === today ? 'Showing today.' : `Showing ${day}.`} Times in {REPORT_TIMEZONE}. Each report loads on its own, so one problem will not hide the others.
        </p>
      </div>

      {actionError && <p role="alert" className="flex gap-2 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100"><AlertTriangle className="size-4 shrink-0" />{actionError}</p>}

      <ReportSection title="Incidents" icon={ClipboardList} widget={onDay(incidents, day, (r) => r.occurred_at)}>
        {(data) => (
          <ReportList items={data} empty="No Incidents on this day." render={(incident) => (
          <div key={incident.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <p className="min-w-0 flex-1 truncate font-bold">{incident.title}</p>
            <Badge variant="outline" className="uppercase">{incident.severity}</Badge>
            <Badge variant={incident.status === 'resolved' ? 'outline' : 'secondary'} className="uppercase">{incident.status}</Badge>
            <span className="text-xs text-muted-foreground">{new Date(incident.occurred_at).toLocaleString()}</span>
            {role && canViewIncidents(role) && incident.status === 'open' && (
              <Button size="sm" variant="outline" disabled={actingOn === `incident-${incident.id}`} onClick={() => void runIncidentAction(incident.id, 'acknowledge')}>
                I&apos;m responding
              </Button>
            )}
            {role && canViewIncidents(role) && incident.status === 'acknowledged' && (
              <Button size="sm" variant="outline" disabled={actingOn === `incident-${incident.id}`} onClick={() => void runIncidentAction(incident.id, 'resolve')}>
                Resolve
              </Button>
            )}
          </div>
          )} />
        )}
      </ReportSection>

      <ReportSection title="Missed Checkpoints" icon={ShieldAlert} widget={onDay(missed, day, (r) => r.missed_at)}>
        {(data) => (
          <ReportList items={data} empty="No missed checkpoints on this day." render={(tap) => (
          <div key={tap.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <p className="min-w-0 flex-1 font-bold">{tap.checkpoint_name}</p>
            {tap.is_spot && <Badge variant="outline">Spot</Badge>}
            <Badge variant="outline">{tap.round_name}</Badge>
            <span className="text-xs text-muted-foreground">{new Date(tap.missed_at).toLocaleString()}</span>
          </div>
          )} />
        )}
      </ReportSection>

      <ReportSection title="Missed checkpoints (after the make-up period)" icon={ShieldAlert} widget={onDay(governedMissed, day, (r) => r.missedAt)}>
        {(data) => (
          <ReportList items={data} empty="No missed checkpoints after the make-up period on this day." render={(tap) => (
          <div key={tap.missedTapId} className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <p className="min-w-0 flex-1 font-bold">{tap.checkpointName}</p>
            <Badge variant="outline" className="uppercase">{tap.catchUpStatus.replace('_', ' ')}</Badge>
            <span className="text-xs text-muted-foreground">{new Date(tap.missedAt).toLocaleString()}</span>
          </div>
          )} />
        )}
      </ReportSection>

      <ReportSection title="Visitor Logs" icon={Users} widget={onDay(visitorLogs, day, (r) => r.occurred_at)}>
        {(data) => (
          <ReportList items={data} empty="No visitors logged on this day." render={(log) => (
          <div key={log.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <p className="min-w-0 flex-1 font-bold">{log.visitor_name}</p>
            <Badge variant="outline">{log.purpose}</Badge>
            <span className="text-xs text-muted-foreground">Host: {log.host_name}</span>
            <span className="text-xs text-muted-foreground">{new Date(log.occurred_at).toLocaleString()}</span>
            <PhotoLink url={log.photo_view_url} />
          </div>
          )} />
        )}
      </ReportSection>

      <ReportSection title="Voluntary Observation Reports" icon={Eye} widget={onDay(vorReports, day, (r) => r.occurred_at)}>
        {(data) => (
          <ReportList items={data} empty="No voluntary observation reports on this day." render={(report) => (
          <div key={report.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <div className="min-w-0 flex-1">{report.remarks ? <ExpandableText text={report.remarks} /> : <span className="italic text-muted-foreground">No remarks</span>}</div>
            <span className="text-xs text-muted-foreground">{new Date(report.occurred_at).toLocaleString()}</span>
            <PhotoLink url={report.photo_view_url} />
          </div>
          )} />
        )}
      </ReportSection>

      <ReportSection title="Daily Occurrence Book" icon={BookText} widget={onDay(dob, day, (r) => r.occurred_at)}>
        {(data) => (
          <ReportList items={data} empty="No Daily Occurrence Book entries on this day." render={(entry) => (
          <div key={entry.id} className="py-3 text-sm">
            <ExpandableText text={entry.entry_text} />
            <p className="mt-1 text-xs text-muted-foreground">{new Date(entry.occurred_at).toLocaleString()}</p>
          </div>
          )} />
        )}
      </ReportSection>

      <ReportSection title="Lone Worker Check-In" icon={UserCheck} widget={lastCheckin}>
        {(data) => !data || dayOfInstant(data.checked_in_at, REPORT_TIMEZONE) !== day ? <EmptyRow text="No Lone Worker Check-In recorded on this day." /> : (
          <div className="text-sm">
            <p>{new Date(data.checked_in_at).toLocaleString()}</p>
            <PhotoLink url={data.selfie_url} />
            <p className="mt-2 text-xs text-muted-foreground">
              Only the most recent Check-In is shown, so it appears here only when it was on this day.
            </p>
          </div>
        )}
      </ReportSection>

      <ReportSection title="SOS alerts" icon={PhoneCall} widget={onDay(sos, day, (r) => r.triggered_at)}>
        {(data) => (
          <ReportList items={data} empty="No SOS alerts on this day." render={(alert) => (
          <div key={alert.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <p className="min-w-0 flex-1 font-bold">{alert.personnel_name ?? 'Guard not identified'}</p>
            <Badge variant={alert.status === 'resolved' || alert.status === 'cancelled' ? 'outline' : 'secondary'} className="uppercase">{alert.status === 'active' ? 'New' : alert.status === 'acknowledged' ? 'Responding' : alert.status === 'cancelled' ? 'False alarm' : alert.status}</Badge>
            <span className="text-xs text-muted-foreground">{new Date(alert.triggered_at).toLocaleString()}</span>
            {role && canRespondToSos(role) && alert.status === 'active' && (
              <Button size="sm" variant="outline" disabled={actingOn === `sos-${alert.id}`} onClick={() => void runSosAction(alert.id, 'acknowledge')}>
                Acknowledge
              </Button>
            )}
            {role && canRespondToSos(role) && (alert.status === 'active' || alert.status === 'acknowledged') && (
              <Button size="sm" variant="outline" disabled={actingOn === `sos-${alert.id}`} onClick={() => void runSosAction(alert.id, 'cancel')}>
                False alarm
              </Button>
            )}
          </div>
          )} />
        )}
      </ReportSection>

      <div className="rounded-2xl border border-dashed bg-muted/20 p-4 text-xs text-muted-foreground">
        A list of past checkpoint scans is not available yet.
      </div>
    </section>
  );
}

function ReportSection<T>({
  title, icon: Icon, widget, children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  widget: Widget<T>;
  children: (data: T) => React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border bg-card">
      <div className="flex items-center gap-2 border-b p-4">
        <Icon className="size-4 text-[#f36f0a]" />
        <h3 className="font-black">{title}{widget.kind === 'loaded' && Array.isArray(widget.data) && <span className="ml-2 text-sm font-normal text-muted-foreground">({widget.data.length})</span>}</h3>
      </div>
      <div className="p-4">
        {widget.kind === 'skipped' && (
          <Empty className="rounded-xl border border-dashed py-6">
            <EmptyMedia variant="icon"><Lock className="size-4" /></EmptyMedia>
            <EmptyContent>
              <EmptyTitle>Unavailable for this role</EmptyTitle>
              <EmptyDescription>{widget.reason}</EmptyDescription>
            </EmptyContent>
          </Empty>
        )}
        {widget.kind === 'loading' && <p className="text-sm text-muted-foreground">Loading…</p>}
        {widget.kind === 'error' && (
          <p role="alert" className="flex gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-100">
            <AlertTriangle className="size-4 shrink-0" />{widget.message}
          </p>
        )}
        {widget.kind === 'loaded' && children(widget.data)}
      </div>
    </div>
  );
}

function ReportList<T>({ items, empty, render }: { items: T[]; empty: string; render: (item: T) => React.ReactNode }) {
  const { visible, remaining, showMore, step } = useShowMore(items, 5, 10);
  if (items.length === 0) return <EmptyRow text={empty} />;
  return (
    <div>
      <div className="divide-y">
        {visible.map((item, index) => <Fragment key={index}>{render(item)}</Fragment>)}
      </div>
      <ShowMore remaining={remaining} onClick={showMore} step={step} />
    </div>
  );
}

function EmptyRow({ text }: { text: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>;
}

function PhotoLink({ url }: { url: string | null }) {
  if (!url) {
    return <span className="flex items-center gap-1 text-xs text-muted-foreground"><ImageOff className="size-3" />No photo</span>;
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#e86405] hover:underline">
      View photo
    </a>
  );
}
