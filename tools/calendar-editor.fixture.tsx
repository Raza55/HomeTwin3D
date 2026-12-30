import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import CalendarView from '../src/components/Calendar/CalendarView';
import EventEditor from '../src/components/Calendar/EventEditor';
import { installation } from '../src/services/installationConfig';
import { LanguageProvider } from '../src/contexts/LanguageContext';
import type { EventDraft } from '../src/services/calendar/haCalendar';
import { CommandError, setActiveHAConnection, type CommandFailureReason, type HALike } from '../src/services/haWebSocket';

installation.calendarStudent = 'Student';
const host = document.createElement('div'); document.body.append(host);
const root = createRoot(host);
let saved: EventDraft | undefined;
let generation = 0;
let closed = 0;
export const result = () => saved;
export const closedCount = () => closed;
const time = (hour: number, minute = 0, day = 2) => new Date(2026, 10, day, hour, minute);
const lesson = (hour: number, subject = 'Math', person = 'Student', day = 2) => ({
  calendar: 'calendar.test', summary: subject, description: `Art: Stundenplan\nFür: ${person}`,
  start: time(hour, 0, day), end: time(hour, 45, day), allDay: false,
});
export function mount(mode = 'new', readOnly = false, failure?: CommandFailureReason) {
  saved = undefined;
  const event = mode === 'new' ? undefined : mode === 'trip' ? {
    calendar: 'calendar.test', uid: 'trip', summary: 'Klassenfahrt', start: time(0), end: time(0, 0, 7), allDay: true,
  } : {
    calendar: 'calendar.test', uid: 'test', summary: 'ÜL: Math', description: 'Für: Student\nSymbol: ul\nNote: 12 Punkte',
    start: mode === 'timed' ? time(8) : time(0), end: mode === 'timed' ? time(8, 45) : time(0, 0, 3), allDay: mode !== 'timed',
  };
  const backend: any = { create: async (_calendar: string, draft: EventDraft) => { if (failure) throw new CommandError(failure, 'Connection is not open'); saved = draft; }, update: async (_event: unknown, draft: EventDraft) => { saved = draft; } };
  flushSync(() => root.render(<LanguageProvider><EventEditor key={++generation} request={{ date: time(0), event, readOnly }} backend={backend}
    calendars={[{ entityId: 'calendar.test', name: 'Test', canCreate: true, canUpdate: true, canDelete: true }]}
    profiles={new Map()} lessons={[lesson(8), lesson(10), lesson(9, 'English'), lesson(11, 'Math', 'Other'), lesson(12, 'Math', 'Student', 3)]}
    persons={['Student', 'Other']} defaultPersons={[]} calendarColor={() => 'orange'} personColor={() => 'orange'} onClose={() => { closed++; }} onSaved={() => {}} /></LanguageProvider>));
}

/** A connection the test can cut, with a full day (more events than a month cell shows) unless the test names its own. */
export const link: { isConnected: boolean; events?: Record<string, unknown>[] } = { isConnected: true };
const pad = (n: number) => String(n).padStart(2, '0');
const connection: HALike = {
  get isConnected() { return link.isConnected; },
  callService: async () => {},
  request: async msg => msg.type === 'get_states'
    ? [{ entity_id: 'calendar.test', state: 'off', attributes: { friendly_name: 'Test', supported_features: 7 } }] : [],
  subscribe: (_msg, onEvent) => {
    const now = new Date(), day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const events = Array.from({ length: 9 }, (_, i) => ({ uid: `event-${i}`, summary: `Termin ${i}`, start: `${day}T${pad(8 + i)}:00:00`, end: `${day}T${pad(8 + i)}:45:00` }));
    const timer = setTimeout(() => onEvent({ events: link.events ?? events }));
    return () => clearTimeout(timer);
  },
  forceReconnect() {}, dispose() {},
};

/** The whole calendar over a stand-in board: one button before it (which opens it), one behind it. */
function Board() {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)}>Uhr</button>
    {open && <CalendarView onClose={() => setOpen(false)} />}
    <button type="button">Licht</button></>;
}
export function mountBoard(setupDone = true) {
  localStorage.setItem('calendar.prefs', JSON.stringify({ regions: [], setupDone, view: 'month' }));
  link.isConnected = true;
  setActiveHAConnection(connection);
  flushSync(() => root.render(<LanguageProvider><Board key={++generation} /></LanguageProvider>));
}
