import { useCallback, useEffect, useMemo, useState } from 'react';
import { getActiveHAConnection, type HALike } from '../../services/haWebSocket';
import { calendarBackend, type CalEvent, type CalendarBackend, type CalendarInfo } from '../../services/calendar/haCalendar';
import { installation } from '../../services/installationConfig';
import { presentCalendarEvents } from '../../services/calendar/presentation';

/** The active HA connection, followed while the Dashboard (re)connects or switches to demo. */
export function useActiveConnection(): HALike | null {
  const [conn, setConn] = useState<HALike | null>(() => getActiveHAConnection());
  useEffect(() => {
    const id = setInterval(() => setConn(current => {
      const next = getActiveHAConnection();
      return next === current ? current : next;
    }), 2000);
    return () => clearInterval(id);
  }, []);
  return conn;
}

export type CalendarStatus = 'offline' | 'loading' | 'ready';

/**
 * Calendars and their events in [start, end). Events arrive by subscription, so changes
 * from other devices or HA automations show up without reloading.
 */
export function useCalendarData(start: Date, end: Date, hidden: string[] = [], enabled = true) {
  const conn = useActiveConnection();
  const backend: CalendarBackend | null = useMemo(() => (enabled ? calendarBackend(conn) : null), [conn, enabled]);
  const [calendars, setCalendars] = useState<CalendarInfo[]>([]);
  const [status, setStatus] = useState<CalendarStatus>(backend ? 'loading' : 'offline');
  const [byCalendar, setByCalendar] = useState<Record<string, CalEvent[]>>({});

  // Calendar list; retried while the connection is still coming up
  useEffect(() => {
    setByCalendar({});
    if (!backend) { setStatus('offline'); setCalendars([]); return; }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    setStatus('loading');
    const load = () => backend.calendars().then(list => {
      if (cancelled) return;
      // Same list, same object: a reload must not renew every subscription.
      setCalendars(current => JSON.stringify(current) === JSON.stringify(list) ? current : list);
      setStatus('ready');
    }).catch(() => { if (!cancelled) timer = setTimeout(load, 3000); });
    load();
    // After a restart of HA the calendars appear one by one: read the list again on
    // reconnect and once more when the integrations have had time to load.
    let connected = conn?.isConnected ?? false;
    let settle: ReturnType<typeof setTimeout>;
    const watch = setInterval(() => {
      const now = conn?.isConnected ?? false;
      if (now && !connected) { clearTimeout(timer); load(); clearTimeout(settle); settle = setTimeout(load, 45_000); }
      connected = now;
    }, 2000);
    return () => { cancelled = true; clearTimeout(timer); clearTimeout(settle); clearInterval(watch); };
  }, [backend, conn]);

  // Some integrations (Google) do not push their own changes to existing subscriptions,
  // so the board subscribes again after it saved something: now and once the integration
  // has had time to sync.
  const [generation, setGeneration] = useState(0);
  const refresh = useCallback(() => {
    setGeneration(g => g + 1);
    setTimeout(() => setGeneration(g => g + 1), 4000);
  }, []);

  // Calendars whose subscription failed; they keep their last good events
  const [failing, setFailing] = useState<string[]>([]);
  const startMs = start.getTime(), endMs = end.getTime();
  const hiddenKey = hidden.join('|');
  useEffect(() => {
    if (!backend || !calendars.length) { setFailing([]); return; }
    const visible = calendars.filter(c => !hidden.includes(c.entityId));
    setByCalendar(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => visible.some(c => c.entityId === id))));
    setFailing(prev => prev.filter(id => visible.some(c => c.entityId === id)));
    const unsubs = visible.map(c => backend.subscribe(c.entityId, new Date(startMs), new Date(endMs), events => {
      setByCalendar(prev => ({ ...prev, [c.entityId]: events }));
      setFailing(prev => (prev.includes(c.entityId) ? prev.filter(id => id !== c.entityId) : prev));
    }, () => setFailing(prev => (prev.includes(c.entityId) ? prev : [...prev, c.entityId]))));
    return () => unsubs.forEach(u => u());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, calendars, startMs, endMs, hiddenKey, generation]);

  const events = useMemo(
    () => presentCalendarEvents(Object.values(byCalendar).flat(), installation.calendarOwners),
    [byCalendar],
  );
  const failingCalendars = useMemo(() => calendars.filter(c => failing.includes(c.entityId)), [calendars, failing]);
  return { backend, calendars, events, status, refresh, failingCalendars };
}
