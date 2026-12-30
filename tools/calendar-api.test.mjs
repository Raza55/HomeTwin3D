import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { connectHA, startServer, createApi, joinDescription, normalizeInput, splitDescription } from '../3dash-addon/calendar-api.mjs';

/** In-memory Home Assistant with one Local Calendar. */
function fakeHA() {
  const events = [];
  let uid = 0;
  const calls = [];
  return {
    events, calls,
    async request(msg) {
      calls.push(msg.type);
      if (msg.type === 'get_states') return [{ entity_id: 'calendar.family', attributes: { friendly_name: 'Family', supported_features: 7 } }];
      if (msg.type === 'calendar/event/create') { events.push({ ...msg.event, start: msg.event.dtstart, end: msg.event.dtend, uid: `u${++uid}`, all_day: msg.event.dtstart.length === 10 }); return null; }
      if (msg.type === 'calendar/event/update') { const e = events.find(x => x.uid === msg.uid); Object.assign(e, { description: undefined, location: undefined }, msg.event, { start: msg.event.dtstart, end: msg.event.dtend }); return null; }
      if (msg.type === 'calendar/event/delete') { events.splice(events.findIndex(x => x.uid === msg.uid), 1); return null; }
      throw new Error(`unexpected ${msg.type}`);
    },
    async snapshot() { return { events: events.map(e => ({ ...e })) }; },
  };
}

const auth = { authorization: 'Bearer secret-token' };
const call = (handle, method, path, { body, query = {}, headers = auth } = {}) => handle({ method, path, query, headers, body });

test('token is required', async () => {
  const handle = createApi({ ha: fakeHA(), apiToken: 'secret-token' });
  assert.equal((await call(handle, 'GET', '/api/calendar', { headers: {} })).status, 401);
  assert.equal((await call(handle, 'GET', '/api/calendar', { headers: { authorization: 'Bearer wrong' } })).status, 401);
  assert.equal((await call(createApi({ ha: fakeHA(), apiToken: '' }), 'GET', '/api/calendar')).status, 503);
  const info = await call(handle, 'GET', '/api/calendar');
  assert.equal(info.status, 200);
  assert.equal(info.body.defaultCalendar, 'calendar.family');
});

test('create, send again unchanged, change, grade kept, delete by ref', async () => {
  const ha = fakeHA();
  const handle = createApi({ ha, apiToken: 'secret-token' });
  const exam = { ref: 'exam-m1-1', summary: 'Klausur Mathematik', start: '2026-10-26T07:50', end: '2026-10-26T09:20', description: 'Stunden 1-2' };
  let r = await call(handle, 'POST', '/api/calendar/events', { body: [exam, { summary: 'Sportfest', start: '2026-07-01' }] });
  assert.deepEqual(r.body.results.map(x => x.status), ['created', 'created']);
  assert.equal(ha.events[0].dtstart, '2026-10-26T07:50:00');
  assert.equal(ha.events[0].description, 'Stunden 1-2\nRef: exam-m1-1');
  assert.equal(ha.events[1].dtend, '2026-07-02', 'all-day end is exclusive in HA');

  r = await call(handle, 'POST', '/api/calendar/events', { body: exam });
  assert.equal(r.body.results[0].status, 'unchanged');

  // A grade entered on the tablet survives an update without grade
  ha.events[0].description = 'Stunden 1-2\nNote: 12 Punkte\nRef: exam-m1-1';
  r = await call(handle, 'POST', '/api/calendar/events', { body: { ...exam, start: '2026-10-27T07:50', end: '2026-10-27T09:20' } });
  assert.equal(r.body.results[0].status, 'updated');
  assert.equal(ha.events.length, 2);
  assert.equal(ha.events[0].dtstart, '2026-10-27T07:50:00');
  assert.deepEqual(splitDescription(ha.events[0].description), { notes: 'Stunden 1-2', ref: 'exam-m1-1', grade: 12, persons: [], timetable: false, symbol: undefined });

  r = await call(handle, 'POST', '/api/calendar/events', { body: { ...exam, start: '2026-10-27T07:50', end: '2026-10-27T09:20', persons: ['Anna'] } });
  assert.equal(ha.events[0].description, 'Stunden 1-2\nFür: Anna\nNote: 12 Punkte\nRef: exam-m1-1');

  r = await call(handle, 'POST', '/api/calendar/events', { body: { ...exam, start: '2026-10-27T07:50', end: '2026-10-27T09:20', grade: 9 } });
  assert.equal(splitDescription(ha.events[0].description).grade, 9);

  const listed = await call(handle, 'GET', '/api/calendar/events', { query: { start: '2026-01-01', end: '2026-12-31', ref: 'exam-m1-1' } });
  assert.equal(listed.body.length, 1);
  assert.equal(listed.body[0].grade, 9);
  assert.deepEqual(listed.body[0].persons, ['Anna'], 'people kept when not sent again');
  assert.equal(listed.body[0].description, 'Stunden 1-2');

  r = await call(handle, 'DELETE', '/api/calendar/events', { query: { ref: 'exam-m1-1' } });
  assert.equal(r.status, 200);
  assert.equal(ha.events.length, 1);
  assert.equal((await call(handle, 'DELETE', '/api/calendar/events', { query: { ref: 'exam-m1-1' } })).status, 404);
});

test('URL form and validation errors per event', async () => {
  const ha = fakeHA();
  const handle = createApi({ ha, apiToken: 'secret-token' });
  const r = await call(handle, 'GET', '/api/calendar/add', { headers: {}, query: { token: 'secret-token', summary: 'Zahnarzt', start: '2026-11-03T15:00', durationMinutes: '30' } });
  assert.equal(r.status, 200);
  assert.equal(ha.events[0].dtend, '2026-11-03T15:30:00');
  const mixed = await call(handle, 'POST', '/api/calendar/events', { body: { calendar: 'calendar.family', events: [{ summary: 'Ok', start: '2026-11-04' }, { summary: '', start: '2026-11-04' }, { summary: 'x', start: 'tomorrow' }] } });
  assert.equal(mixed.status, 207);
  assert.deepEqual(mixed.body.results.map(x => x.status), ['created', 'error', 'error']);
  assert.throws(() => normalizeInput({ summary: 'a', start: '2026-11-04T10:00', end: '2026-11-04T09:00' }, 'calendar.family'), /after start/);
  assert.throws(() => normalizeInput({ summary: 'a', start: '2026-11-04', grade: 16 }, 'calendar.family'), /0-15/);
});

/** Local wall time of an instant, in the time zone of the test process (as the add-on does). */
function wall(value) {
  const d = new Date(value);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

test('zoned start times give consistent local start and end', () => {
  const offset = normalizeInput({ summary: 'Zahnarzt', start: '2026-11-03T15:00+01:00', durationMinutes: 30 }, 'calendar.family');
  assert.equal(offset.dtstart, wall('2026-11-03T15:00+01:00'));
  assert.equal(offset.dtend, wall('2026-11-03T15:30+01:00'));
  const utc = normalizeInput({ summary: 'Zahnarzt', start: '2026-11-03T14:00Z', end: '2026-11-03T15:00Z' }, 'calendar.family');
  assert.equal(utc.dtstart, wall('2026-11-03T14:00Z'));
  assert.equal(utc.dtend, wall('2026-11-03T15:00Z'));
  for (const v of [offset.dtstart, offset.dtend, utc.dtstart, utc.dtend]) assert.doesNotMatch(v, /Z|[+-]\d{2}:\d{2}$/);
});

test('string booleans from the URL form are read as booleans', async () => {
  const timed = normalizeInput({ summary: 'Termin', start: '2026-11-03T15:00', allDay: 'false' }, 'calendar.family');
  assert.equal(timed.allDay, false);
  assert.equal(timed.dtstart, '2026-11-03T15:00:00');
  assert.equal(normalizeInput({ summary: 'Termin', start: '2026-11-03', allDay: 'true' }, 'calendar.family').dtend, '2026-11-04');
  assert.equal(normalizeInput({ summary: 'Termin', start: '2026-11-03', timetable: '0' }, 'calendar.family').timetable, false);
  assert.equal(normalizeInput({ summary: 'Termin', start: '2026-11-03', timetable: '1' }, 'calendar.family').timetable, true);
  assert.equal(normalizeInput({ summary: 'Termin', start: '2026-11-03', timetable: true }, 'calendar.family').timetable, true);
  assert.throws(() => normalizeInput({ summary: 'Termin', start: '2026-11-03', allDay: 'maybe' }, 'calendar.family'), /allDay: true or false/);

  const ha = fakeHA();
  const handle = createApi({ ha, apiToken: 'secret-token' });
  const add = (query) => call(handle, 'GET', '/api/calendar/add', { headers: {}, query: { token: 'secret-token', ...query } });
  assert.equal((await add({ ref: 'dentist', summary: 'Zahnarzt', start: '2026-11-03T15:00' })).status, 200);
  const kept = await add({ ref: 'dentist', summary: 'Zahnarzt', start: '2026-11-03T15:00', delete: '0' });
  assert.equal(kept.body.results[0].status, 'unchanged', 'delete=0 does not delete');
  assert.equal(ha.events.length, 1);
  assert.equal((await add({ ref: 'dentist', delete: '1' })).body.results[0].status, 'deleted');
  assert.equal(ha.events.length, 0);
});

test('impossible days are rejected and long titles are capped', () => {
  assert.throws(() => normalizeInput({ summary: 'a', start: '2026-02-31' }, 'calendar.family'), /no such day/);
  assert.throws(() => normalizeInput({ summary: 'a', start: '2026-02-31T10:00' }, 'calendar.family'), /no such day/);
  assert.throws(() => normalizeInput({ summary: 'a', start: '2026-02-27', end: '2026-02-30' }, 'calendar.family'), /on or after start/);
  assert.throws(() => normalizeInput({ summary: 'a', start: '2026-02-27T10:00', end: '2026-02-30T11:00' }, 'calendar.family'), /end must be/);
  assert.equal(normalizeInput({ summary: 'a', start: '2028-02-29' }, 'calendar.family').dtend, '2028-03-01');
  assert.equal(normalizeInput({ summary: 'x'.repeat(500), start: '2026-11-03' }, 'calendar.family').summary.length, 200);
  // The cut never halves an emoji
  const emoji = normalizeInput({ summary: `${'x'.repeat(199)}\u{1F393}\u{1F393}`, start: '2026-11-03' }, 'calendar.family').summary;
  assert.equal(emoji, `${'x'.repeat(199)}\u{1F393}`);
  assert.equal(emoji.isWellFormed?.() ?? true, true);
});

test('sending a zoned event again reports unchanged', async () => {
  const ha = fakeHA();
  const handle = createApi({ ha, apiToken: 'secret-token' });
  const event = { ref: 'zoned', summary: 'Elternabend', start: '2026-11-05T19:00+01:00', end: '2026-11-05T20:30+01:00' };
  assert.equal((await call(handle, 'POST', '/api/calendar/events', { body: event })).body.results[0].status, 'created');
  // HA answers with seconds and its own offset
  ha.events[0].start = `${ha.events[0].start}+01:00`;
  ha.events[0].end = `${ha.events[0].end}+01:00`;
  assert.equal((await call(handle, 'POST', '/api/calendar/events', { body: event })).body.results[0].status, 'unchanged');
});

test('description lines other than the timetable marker stay in the notes', () => {
  const meta = splitDescription('Vorsorge\nArt: Vorsorge\nArt: Stundenplan\nRef: r1');
  assert.equal(meta.notes, 'Vorsorge\nArt: Vorsorge');
  assert.equal(meta.timetable, true);
  assert.equal(joinDescription(meta), 'Vorsorge\nArt: Vorsorge\nArt: Stundenplan\nRef: r1');
});

test('WebSocket client: auth, request, subscription snapshot with unsubscribe', async () => {
  const { connectHA } = await import('../3dash-addon/calendar-api.mjs');
  const sent = [];
  class FakeSocket {
    constructor() { queueMicrotask(() => this.receive({ type: 'auth_required' })); }
    receive(msg) { this.onmessage?.({ data: JSON.stringify(msg) }); }
    send(raw) {
      const msg = JSON.parse(raw);
      sent.push(msg);
      if (msg.type === 'auth') queueMicrotask(() => this.receive({ type: msg.access_token === 'tok' ? 'auth_ok' : 'auth_invalid' }));
      else if (msg.type === 'get_states') queueMicrotask(() => { this.onmessage?.({ data: null }); /* seen from Node's client */ this.receive({ type: 'result', id: msg.id, success: true, result: [1, 2] }); });
      else if (msg.type === 'calendar/event/subscribe') queueMicrotask(() => {
        this.receive({ type: 'result', id: msg.id, success: true, result: null });
        this.receive({ type: 'event', id: msg.id, event: { events: [{ summary: 'A', uid: 'u1' }] } });
      });
      else if (msg.type === 'unsubscribe_events') queueMicrotask(() => this.receive({ type: 'result', id: msg.id, success: true, result: null }));
      else if (msg.type === 'calendar/event/create') queueMicrotask(() => this.receive({ type: 'result', id: msg.id, success: false, error: { message: 'nope' } }));
    }
    close() { this.onclose?.(); }
  }
  const ha = connectHA({ url: 'ws://x', token: 'tok', WebSocketImpl: FakeSocket });
  assert.deepEqual(await ha.request({ type: 'get_states' }), [1, 2]);
  assert.deepEqual(await ha.snapshot({ type: 'calendar/event/subscribe', entity_id: 'calendar.family', start: 'a', end: 'b' }), { events: [{ summary: 'A', uid: 'u1' }] });
  await new Promise(r => setTimeout(r, 10));
  const sub = sent.find(m => m.type === 'calendar/event/subscribe');
  assert.equal(sent.find(m => m.type === 'unsubscribe_events')?.subscription, sub.id);
  await assert.rejects(ha.request({ type: 'calendar/event/create' }), /nope/);
  await assert.rejects(connectHA({ url: 'ws://x', token: 'bad', WebSocketImpl: FakeSocket }).request({ type: 'get_states' }), /rejected/);
});

test('iCalendar feed: read-only token, person filter, escaping and folding', async () => {
  const { buildIcs } = await import('../3dash-addon/calendar-api.mjs');
  const ha = fakeHA();
  const handle = createApi({ ha, apiToken: 'secret-token', feedToken: 'feed-token-0123456789' });
  await call(handle, 'POST', '/api/calendar/events', { body: [
    { ref: 'a', summary: 'Klausur Mathematik', start: '2026-10-26T07:50', end: '2026-10-26T09:20', persons: ['Anna'], grade: 11, description: 'Raum 1, Stunden 1-2' },
    { ref: 'b', summary: 'Zahnarzt', start: '2026-10-27T08:00', persons: ['Ben'], location: 'Praxis; Haus 2' },
    { ref: 'c', summary: 'Wandertag', start: '2026-10-28' },
    { ref: 'd', summary: 'Anna: M1', start: '2026-10-26T09:35', persons: ['Anna'], timetable: true, rrule: 'FREQ=WEEKLY;COUNT=3' },
  ] });
  const feed = (query) => call(handle, 'GET', '/api/calendar/feed.ics', { headers: {}, query });
  assert.equal((await feed({})).status, 401);
  assert.equal((await feed({ token: 'wrong' })).status, 401);
  const all = await feed({ token: 'feed-token-0123456789' });
  assert.equal(all.status, 200);
  assert.equal(all.contentType, 'text/calendar; charset=utf-8');
  assert.equal(all.raw.match(/BEGIN:VEVENT/g).length, 3, 'timetable lessons stay out of the feed');
  assert.equal((await feed({ token: 'feed-token-0123456789', timetable: '1' })).raw.match(/BEGIN:VEVENT/g).length, 4);
  assert.equal(ha.events[3].description, 'Art: Stundenplan\nFür: Anna\nRef: d');
  assert.match(all.raw, /DTSTART;VALUE=DATE:20261028\r\nDTEND;VALUE=DATE:20261029/);
  assert.match(all.raw, /DESCRIPTION:Raum 1\\, Stunden 1-2\\nFür: Anna\\nNote: 11 Punkte/);
  assert.match(all.raw, /LOCATION:Praxis\\; Haus 2/);
  assert.doesNotMatch(all.raw, /Ref:/, 'API keys stay internal');
  // The feed token cannot write
  assert.equal((await call(handle, 'POST', '/api/calendar/events', { headers: { authorization: 'Bearer feed-token-0123456789' }, body: { summary: 'x', start: '2026-10-29' } })).status, 401);

  const anna = await feed({ token: 'feed-token-0123456789', person: 'anna' });
  assert.equal(anna.raw.match(/BEGIN:VEVENT/g).length, 1);
  assert.match(anna.raw, /X-WR-CALNAME:anna/);
  assert.equal((await feed({ token: 'feed-token-0123456789', calendar: 'calendar.other' })).status, 404);

  const long = buildIcs([{ uid: 'u', start: '2026-10-28', end: '2026-10-29', summary: 'Ä'.repeat(60) }], { now: new Date(0) });
  for (const line of long.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.match(long, /SUMMARY:Ä+\r\n Ä+/);
});

test('an update clears location and description that were removed', async () => {
  const ha = fakeHA();
  const updates = [];
  const request = ha.request;
  ha.request = async msg => { if (msg.type.endsWith('/update')) updates.push(msg.event); return request(msg); };
  const handle = createApi({ ha, apiToken: 'secret-token' });
  await call(handle, 'POST', '/api/calendar/events', { body: { summary: 'Treffen', start: '2026-11-03T15:00', location: 'Halle', description: 'Notiz' } });
  await call(handle, 'POST', '/api/calendar/events', { body: { uid: 'u1', summary: 'Treffen', start: '2026-11-03T15:00', location: '', description: '' } });
  assert.equal(updates[0].location, '');
  assert.equal(updates[0].description, '');
});

test('feed: a failing calendar keeps its last events; without any the feed fails as a whole', async () => {
  const ha = fakeHA();
  const handle = createApi({ ha, apiToken: 'secret-token', feedToken: 'feed' });
  await call(handle, 'POST', '/api/calendar/events', { body: { summary: 'Treffen', start: '2026-11-03T15:00' } });
  const feed = h => call(h, 'GET', '/api/calendar/feed.ics', { headers: {}, query: { token: 'feed' } });
  assert.match((await feed(handle)).raw, /SUMMARY:Treffen/);
  ha.snapshot = async () => { throw new Error('integration failed'); };
  const stale = await feed(handle);
  assert.equal(stale.status, 200);
  assert.match(stale.raw, /SUMMARY:Treffen/);
  assert.equal((await feed(createApi({ ha, apiToken: 'secret-token', feedToken: 'feed' }))).status, 502);
});

test('server: an invalid address is refused and split characters stay intact', async () => {
  const seen = [];
  const server = startServer({ port: 0, handle: async req => { seen.push(req.body); return { status: 200, body: {} }; } });
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();
  const send = (path, parts = []) => new Promise((resolve, reject) => {
    const req = http.request({ port, host: '127.0.0.1', path, method: parts.length ? 'POST' : 'GET' }, res => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
    (async () => { for (const part of parts) { req.write(part); await new Promise(r => setTimeout(r, 30)); } req.end(); })();
  });
  try {
    assert.equal(await send('//[/../api/calendar'), 400);
    const bytes = Buffer.from('{"summary":"Prüfung"}'), cut = bytes.indexOf(0xc3) + 1;
    assert.equal(await send('/api/calendar/events', [bytes.subarray(0, cut), bytes.subarray(cut)]), 200);
    assert.deepEqual(seen, [{ summary: 'Prüfung' }]);
  } finally { server.closeAllConnections(); server.close(); }
});

test('a Home Assistant that accepts but never answers does not block later requests', async () => {
  let sockets = 0;
  class SilentThenReady {
    constructor() { if (++sockets > 1) queueMicrotask(() => this.onmessage({ data: '{"type":"auth_required"}' })); }
    send(text) {
      const msg = JSON.parse(text);
      queueMicrotask(() => this.onmessage({ data: JSON.stringify(msg.type === 'auth' ? { type: 'auth_ok' } : { type: 'result', id: msg.id, success: true, result: 'ok' }) }));
    }
    close() { setTimeout(() => this.onclose(), 5); }
  }
  const ha = connectHA({ url: 'ws://test', token: 't', WebSocketImpl: SilentThenReady, handshakeMs: 20 });
  await assert.rejects(ha.request({ type: 'x' }), /did not answer/);
  assert.equal(await ha.request({ type: 'x' }), 'ok');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(await ha.request({ type: 'x' }), 'ok', 'the late close of the first socket is ignored');
  assert.equal(sockets, 2);
});
