import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveRule, readRepeat, repeatRule } from '../src/services/calendar/recurrence.ts';
import { calendarBackend } from '../src/services/calendar/haCalendar.ts';

test('custom intervals generate interoperable recurrence rules', () => {
  assert.equal(repeatRule('WEEKLY', 2), 'FREQ=WEEKLY;INTERVAL=2');
  assert.equal(repeatRule('MONTHLY', 3), 'FREQ=MONTHLY;INTERVAL=3');
  assert.equal(repeatRule('DAILY', 1), 'FREQ=DAILY');
  assert.equal(repeatRule('', 1), undefined);
  for (const n of [0, -1, 1.5, NaN, Infinity]) assert.throws(() => repeatRule('WEEKLY', n));
});
test('editing interval preserves weekdays and ending conditions', () => {
  const rule = 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=10;WKST=MO';
  assert.deepEqual(readRepeat(rule), { repeat: 'WEEKLY', interval: 2 });
  assert.equal(repeatRule('WEEKLY', 2, rule), rule);
  assert.equal(repeatRule('WEEKLY', 3, rule), 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=10;WKST=MO;INTERVAL=3');
  assert.equal(repeatRule('WEEKLY', 1, rule), 'FREQ=WEEKLY;BYDAY=MO,WE;COUNT=10;WKST=MO');
  assert.equal(repeatRule('MONTHLY', 2, rule), 'FREQ=MONTHLY;INTERVAL=2');
  const other = 'FREQ=HOURLY;INTERVAL=6;UNTIL=20271231T120000Z';
  assert.equal(readRepeat(other).repeat, 'CUSTOM');
  assert.equal(repeatRule('CUSTOM', 6, other), other);
});
test('a moved series takes its weekday or day of the month along', () => {
  const wed = new Date(2027, 0, 20), thu = new Date(2027, 0, 21);
  assert.equal(moveRule('FREQ=WEEKLY;BYDAY=WE;COUNT=6', wed, thu), 'FREQ=WEEKLY;BYDAY=TH;COUNT=6');
  assert.equal(moveRule('FREQ=MONTHLY;BYMONTHDAY=20', wed, thu), 'FREQ=MONTHLY;BYMONTHDAY=21');
  assert.equal(moveRule('FREQ=WEEKLY;BYDAY=MO,WE', wed, thu), 'FREQ=WEEKLY;BYDAY=MO,WE', 'several days stay');
  assert.equal(moveRule('FREQ=WEEKLY;BYDAY=WE', wed, wed), 'FREQ=WEEKLY;BYDAY=WE');
  assert.equal(moveRule(undefined, wed, thu), undefined);
});
test('changes from one date on: what an update cannot express replaces the rest of the series', async () => {
  const sent = [];
  const backend = calendarBackend({
    subscribe: () => () => {},
    request: async msg => { sent.push(msg); return msg.type === 'get_states' ? [{ entity_id: 'calendar.local', attributes: { supported_features: 7 } }] : null; },
  });
  await backend.calendars();
  const series = { calendar: 'calendar.local', uid: 's1', recurrenceId: '20270120T100000', rrule: 'FREQ=WEEKLY;BYDAY=WE', summary: 'Training',
    start: new Date(2027, 0, 20, 10), end: new Date(2027, 0, 20, 11), allDay: false };
  const change = async (draft, scope = 'future') => { sent.length = 0; await backend.update(series, { ...series, ...draft }, scope); return sent.map(m => m.type.slice(15)); };
  assert.deepEqual(await change({ summary: 'Neu' }), ['update'], 'an unchanged length stays a normal update');
  assert.equal(sent[0].recurrence_range, 'THISANDFUTURE');
  assert.equal(sent[0].event.rrule, undefined, 'Home Assistant keeps the unchanged rule and counts the remaining dates');
  await change({ rrule: 'FREQ=WEEKLY;BYDAY=WE;INTERVAL=2' });
  assert.equal(sent[0].event.rrule, 'FREQ=WEEKLY;BYDAY=WE;INTERVAL=2');
  assert.deepEqual(await change({ start: new Date(2027, 0, 21, 10), end: new Date(2027, 0, 21, 11) }), ['update']);
  assert.equal(sent[0].event.rrule, 'FREQ=WEEKLY;BYDAY=TH');
  assert.deepEqual(await change({ rrule: undefined }), ['create', 'delete'], 'the repetition ends here');
  assert.equal(sent[0].event.rrule, undefined);
  assert.deepEqual([sent[1].uid, sent[1].recurrence_id, sent[1].recurrence_range], ['s1', '20270120T100000', 'THISANDFUTURE'], 'earlier dates stay');
  assert.deepEqual(await change({ end: new Date(2027, 0, 20, 12) }), ['create', 'delete'], 'a new length');
  assert.equal(sent[0].event.rrule, 'FREQ=WEEKLY;BYDAY=WE');
  assert.deepEqual(await change({ end: new Date(2027, 0, 20, 12), rrule: 'FREQ=WEEKLY;COUNT=6' }), ['update'], 'only Home Assistant can count the remaining dates');
  assert.deepEqual(await change({ rrule: undefined, end: new Date(2027, 0, 20, 12) }, 'this'), ['update']);
  assert.equal(sent[0].recurrence_range, undefined);
});
test('demo expands every second week, not every week', async () => {
  const data = new Map();
  globalThis.localStorage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const backend = calendarBackend({ request: async () => [] });
  await backend.create('calendar.demo', { summary: 'Training', start: new Date(2026, 9, 5, 10), end: new Date(2026, 9, 5, 11), allDay: false, rrule: repeatRule('WEEKLY', 2) });
  let unsubscribe;
  const events = await new Promise(resolve => { unsubscribe = backend.subscribe('calendar.demo', new Date(2026, 9, 1), new Date(2026, 10, 1), resolve); });
  unsubscribe();
  assert.deepEqual(events.map(e => e.start.getDate()), [5, 19]);
  delete globalThis.localStorage;
});
test('calendars without update support are edited by create and delete', async () => {
  const { canEditEvent } = await import('../src/services/calendar/haCalendar.ts');
  const sent = [];
  const conn = {
    subscribe: () => () => {},
    request: async msg => {
      sent.push(msg);
      return msg.type === 'get_states' ? [{ entity_id: 'calendar.cloud', attributes: { supported_features: 3 } }, { entity_id: 'calendar.local', attributes: { supported_features: 7 } }] : null;
    },
  };
  const backend = calendarBackend(conn);
  const [cloud, local] = await backend.calendars();
  const single = { calendar: 'calendar.cloud', uid: 'a1', summary: 'Dentist', start: new Date(2026, 11, 4, 10, 30), end: new Date(2026, 11, 4, 12), allDay: false };
  assert.equal(canEditEvent(cloud, single), true);
  assert.equal(canEditEvent(cloud, { ...single, rrule: 'FREQ=WEEKLY', recurrenceId: '20261204T103000' }), false);
  assert.equal(canEditEvent(local, { ...single, calendar: 'calendar.local', rrule: 'FREQ=WEEKLY' }), true);
  sent.length = 0;
  await backend.update(single, { ...single, summary: 'Dentist Finthen' });
  assert.deepEqual(sent.map(m => m.type), ['calendar/event/create', 'calendar/event/delete']);
  assert.equal(sent[0].event.summary, 'Dentist Finthen');
  assert.equal(sent[1].uid, 'a1');
  sent.length = 0;
  await backend.update({ ...single, calendar: 'calendar.local' }, single);
  assert.deepEqual(sent.map(m => m.type), ['calendar/event/update']);
});
