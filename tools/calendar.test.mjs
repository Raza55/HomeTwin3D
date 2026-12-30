import { test } from 'node:test';
import assert from 'node:assert/strict';
import { easterSunday, publicHolidays } from '../src/services/calendar/holidays.ts';
import { schoolHolidayOn, mergeHolidays } from '../src/services/calendar/schoolHolidays.ts';
import { parseQuickText } from '../src/services/calendar/quickParse.ts';
import { buildProfiles, suggest } from '../src/services/calendar/learning.ts';
import { isoWeek, monthGrid, ymd, isoLocal } from '../src/services/calendar/dates.ts';
import { moonPhases, seasonStarts, yearDates } from '../src/services/calendar/yearDates.ts';

// Tuesday, 6 October 2026, 10:00
const now = new Date(2026, 9, 6, 10, 0);

test('easter and Rhineland-Palatinate public holidays', () => {
  assert.equal(ymd(easterSunday(2026)), '2026-04-05');
  assert.equal(ymd(easterSunday(2027)), '2027-03-28');
  const rp = publicHolidays(2026, 'DE-RP').map(h => `${h.date} ${h.name}`);
  assert.deepEqual(rp, [
    '2026-01-01 Neujahr', '2026-04-03 Karfreitag', '2026-04-06 Ostermontag', '2026-05-01 Tag der Arbeit',
    '2026-05-14 Christi Himmelfahrt', '2026-05-25 Pfingstmontag', '2026-06-04 Fronleichnam',
    '2026-10-03 Tag der Deutschen Einheit', '2026-11-01 Allerheiligen', '2026-12-25 1. Weihnachtsfeiertag', '2026-12-26 2. Weihnachtsfeiertag',
  ]);
  assert.ok(publicHolidays(2026, 'DE-SN').some(h => h.date === '2026-11-18' && h.name === 'Buß- und Bettag'));
  assert.ok(!publicHolidays(2026, 'DE-HE').some(h => h.name === 'Allerheiligen'));
});

test('school holidays: lookup and fetched data replacing bundled range', () => {
  const bundled = [{ start: '2026-10-05', end: '2026-10-16', name: 'Herbstferien' }, { start: '2029-10-22', end: '2029-11-02', name: 'Herbstferien' }];
  assert.equal(schoolHolidayOn(bundled, '2026-10-06')?.name, 'Herbstferien');
  assert.equal(schoolHolidayOn(bundled, '2026-10-17'), undefined);
  const merged = mergeHolidays(bundled, { fetchedAt: 0, from: '2025-01-01', to: '2027-12-31', holidays: [{ start: '2026-10-06', end: '2026-10-16', name: 'Herbstferien' }] });
  assert.deepEqual(merged.map(h => h.start), ['2026-10-06', '2029-10-22']);
});

test('quick text: dates, times, durations and title', () => {
  assert.deepEqual(parseQuickText('Zahnarzt morgen 15 Uhr', now), { title: 'Zahnarzt', date: '2026-10-07', startMinutes: 900 });
  assert.deepEqual(parseQuickText('Elternabend am Dienstag um 19:30 2 Stunden', now), { title: 'Elternabend', date: '2026-10-13', startMinutes: 1170, durationMinutes: 120 });
  assert.deepEqual(parseQuickText('Oma Geburtstag 12. März ganztägig', now), { title: 'Oma Geburtstag', date: '2027-03-12', allDay: true });
  assert.deepEqual(parseQuickText('Training von 17 bis 18:30 Uhr', now), { title: 'Training', startMinutes: 1020, durationMinutes: 90 });
  assert.deepEqual(parseQuickText('Friseur 24.10. halb drei nachmittags', now), { title: 'Friseur', date: '2026-10-24', startMinutes: 870 });
  assert.deepEqual(parseQuickText('Kino übermorgen abends um 8', now), { title: 'Kino', date: '2026-10-08', startMinutes: 1200 });
  assert.deepEqual(parseQuickText('Joggen 45 min', now), { title: 'Joggen', durationMinutes: 45 });
  assert.deepEqual(parseQuickText('Einkaufen', now), { title: 'Einkaufen' });
});

test('quick text: numbers that are no time and dates that do not exist stay in the title', () => {
  for (const title of ['Mathe Kapitel 3-5', 'Raum 10-12', 'Buch Seite 10 bis 14', 'Aufgaben 2-4', 'Uno 3-5'])
    assert.deepEqual(parseQuickText(title, now), { title });
  assert.deepEqual(parseQuickText('Mathe Kapitel 10-12 morgen', now), { title: 'Mathe Kapitel 10-12', date: '2026-10-07' });
  assert.deepEqual(parseQuickText('Training 17-19', now), { title: 'Training', startMinutes: 1020, durationMinutes: 120 });
  assert.deepEqual(parseQuickText('Training 5-6 Uhr', now), { title: 'Training', startMinutes: 300, durationMinutes: 60 });
  assert.deepEqual(parseQuickText('Training von 5 bis 6', now), { title: 'Training', startMinutes: 300, durationMinutes: 60 });
  assert.deepEqual(parseQuickText('Kapitel 3-5 Montag 17-19 Uhr', now), { title: 'Kapitel 3-5', date: '2026-10-12', startMinutes: 1020, durationMinutes: 120 });
  assert.equal(parseQuickText('Oma 29.2.', new Date(2027, 5, 1)).date, '2028-02-29', 'the next year has one');
  assert.equal(parseQuickText('Abgabe 31. April', now).date, undefined);
  assert.equal(parseQuickText('Abgabe 29. Februar', now).date, undefined, '2027 has no 29 February');
  assert.equal(parseQuickText('Abgabe 29.2.', now).date, undefined);
  assert.equal(parseQuickText('Abgabe 29. Februar 2028', now).date, '2028-02-29');
  assert.equal(parseQuickText('Abgabe 29.2.2028', now).date, '2028-02-29');
});

test('moving an appointment keeps its length in days', async () => {
  const { movedEnd } = await import('../src/services/calendar/dates.ts');
  assert.equal(movedEnd('2026-10-06', '2026-10-06', '2026-10-09'), '2026-10-09');
  assert.equal(movedEnd('2026-10-06', '2026-10-10', '2026-11-02'), '2026-11-06');
  assert.equal(movedEnd('2026-10-20', '2026-10-27', '2026-03-25'), '2026-04-01', 'across clock changes');
  assert.equal(movedEnd('2026-10-10', '2026-10-06', '2026-10-12'), '2026-10-12', 'an end before the start counts as one day');
});

test('learning: usual time, duration, weekday and ranking', () => {
  const samples = [
    { summary: 'Fußball', start: '2026-09-01T17:00:00+02:00', end: '2026-09-01T18:30:00+02:00', allDay: false, calendar: 'calendar.family' },
    { summary: 'Fußball', start: '2026-09-08T17:00:00+02:00', end: '2026-09-08T18:30:00+02:00', allDay: false, calendar: 'calendar.family' },
    { summary: 'fußball ', start: '2026-09-15T17:05:00+02:00', end: '2026-09-15T18:30:00+02:00', allDay: false },
    { summary: 'Friseur', start: '2026-08-01T10:00:00+02:00', end: '2026-08-01T11:00:00+02:00', allDay: false },
    { summary: 'Müll', start: '2026-09-02', end: '2026-09-03', allDay: true },
  ];
  const profiles = buildProfiles(samples);
  const [first] = suggest(profiles, 'fu', now.getTime());
  assert.equal(first.title, 'Fußball');
  assert.equal(first.count, 3);
  assert.equal(first.startMinutes, 17 * 60);
  assert.equal(first.durationMinutes, 90);
  assert.equal(first.weekday, 2);
  assert.equal(first.calendar, 'calendar.family');
  assert.deepEqual(suggest(profiles, 'f', now.getTime()).map(s => s.title.toLowerCase()), ['fußball', 'friseur']);
  assert.equal(suggest(profiles, 'mü', now.getTime())[0].allDay, true);
  assert.equal(suggest(profiles, 'xyz', now.getTime()).length, 0);
});

test('date helpers', () => {
  assert.equal(isoWeek(new Date(2026, 9, 6)), 41);
  assert.equal(isoWeek(new Date(2027, 0, 1)), 53);
  assert.equal(ymd(monthGrid(2026, 9)[0]), '2026-09-28');
  assert.match(isoLocal(new Date(2026, 9, 7, 15, 0)), /^2026-10-07T15:00:00[+-]\d{2}:\d{2}$/);
});

test('marks for several states name the states a holiday applies to', async () => {
  const { makeMarks } = await import('../src/services/calendar/marks.ts');
  const school = { 'DE-RP': [{ start: '2026-10-05', end: '2026-10-16', name: 'Herbstferien' }], 'DE-HE': [{ start: '2026-10-05', end: '2026-10-17', name: 'Herbstferien' }] };
  const one = makeMarks([2026], ['DE-RP'], true, school, true);
  assert.equal(one('2026-06-04').holiday, 'Fronleichnam');
  assert.equal(one('2026-10-06').school.name, 'Herbstferien');
  const two = makeMarks([2026], ['DE-RP', 'DE-SN'], true, school, true);
  assert.equal(two('2026-06-04').holiday, 'Fronleichnam (RP)');
  assert.equal(two('2026-10-03').holiday, 'Tag der Deutschen Einheit');
  assert.equal(two('2026-10-31').holiday, 'Reformationstag (SN)');
  assert.equal(two('2026-10-06').school.name, 'Herbstferien (RP)');
  assert.equal(makeMarks([2026], ['DE-RP', 'DE-HE'], true, school, true)('2026-10-06').school.name, 'Herbstferien');
  assert.deepEqual(makeMarks([2026], [], true, school, true)('2026-10-03'), {});
});

test('event data lines: people, grade and API key', async () => {
  const m = await import('../src/services/calendar/eventMeta.ts');
  assert.equal(m.isExam('Klausur Mathematik'), true);
  assert.equal(m.isExam('Zahnarzt'), false);
  const desc = 'Kurs M1, Stunden 1-2\nFür: Anna, Ben\nNote: 11 Punkte\nRef: exam-m1-1';
  assert.deepEqual(m.readMeta(desc), { notes: 'Kurs M1, Stunden 1-2', persons: ['Anna', 'Ben'], grade: 11, ref: 'exam-m1-1', timetable: false, symbol: undefined });
  assert.equal(m.writeMeta(m.readMeta(desc)), desc);
  assert.equal(m.writeMeta({ notes: '', persons: [], grade: 1 }), 'Note: 1 Punkt');
  assert.deepEqual(m.readMeta('', 'Anna: Klausur Latein', ['Anna', 'Ben']).persons, ['Anna'], 'title prefix of a known person');
  assert.deepEqual(m.readMeta('', 'Schule: Wandertag', ['Anna']).persons, []);
  assert.equal(m.readMeta('Note: 16 Punkte').grade, undefined);
  // Only the timetable marker is a data line; other "Art:" lines are notes and survive a save
  assert.equal(m.readMeta('Vorsorge\nArt: Vorsorge').notes, 'Vorsorge\nArt: Vorsorge');
  assert.equal(m.writeMeta(m.readMeta('Vorsorge\nArt: Vorsorge')), 'Vorsorge\nArt: Vorsorge');
  assert.deepEqual([15, 13, 12, 10, 9, 7, 6, 4, 3, 1, 0].map(m.pointsToGrade), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6]);
  assert.equal(m.personInitials('Anna', ['Anna', 'Ben']), 'A');
  assert.equal(m.personInitials('Robin', ['Robin', 'Rosa']), 'Ro');
});

test('timetable lessons: only on school days, not while away or writing an exam', async () => {
  const { schoolLessons, lessonTitle } = await import('../src/services/calendar/timetable.ts');
  const { readMeta, writeMeta } = await import('../src/services/calendar/eventMeta.ts');
  const ev = (summary, start, end, description = '', allDay = false) => ({ calendar: 'calendar.family', summary, description, start: new Date(start), end: new Date(end), allDay });
  const persons = (e) => readMeta(e.description, e.summary, ['Anna', 'Ben']).persons;
  const lesson = (summary, from, to) => ev(summary, `2026-11-02T${from}`, `2026-11-02T${to}`, 'Raum 1\nArt: Stundenplan\nFür: Anna');
  const monday = new Date(2026, 10, 2);
  const lessons = [lesson('Anna: M1', '07:50', '09:20'), lesson('Anna: E1', '09:35', '11:05')];
  assert.equal(readMeta(lessons[0].description).timetable, true);
  assert.equal(writeMeta(readMeta(lessons[0].description)), 'Raum 1\nArt: Stundenplan\nFür: Anna');
  assert.deepEqual(schoolLessons(monday, lessons, [], {}, persons).map(l => l.summary), ['Anna: M1', 'Anna: E1']);
  assert.equal(schoolLessons(monday, lessons, [], { holiday: 'Feiertag' }, persons).length, 0);
  assert.equal(schoolLessons(monday, lessons, [], { school: {} }, persons).length, 0);
  assert.equal(schoolLessons(new Date(2026, 10, 1), lessons, [], {}, persons).length, 0, 'Sunday');
  assert.equal(schoolLessons(monday, lessons, [ev('Schule: beweglicher Ferientag (unterrichtsfrei)', '2026-11-02T00:00', '2026-11-03T00:00', '', true)], {}, persons).length, 0);
  // Exam of the same person replaces the lesson at that time; someone else's exam does not
  const exam = ev('Klausur Mathematik', '2026-11-02T07:50', '2026-11-02T09:20', 'Für: Anna');
  assert.deepEqual(schoolLessons(monday, lessons, [exam], {}, persons).map(l => l.summary), ['Anna: E1']);
  assert.equal(schoolLessons(monday, lessons, [{ ...exam, description: 'Für: Ben' }], {}, persons).length, 2);
  // Away: internship (all day) or a multi-day trip
  assert.equal(schoolLessons(monday, lessons, [ev('Anna: Berufspraktikum', '2026-11-02T00:00', '2026-11-14T00:00', '', true)], {}, persons).length, 0);
  assert.deepEqual(schoolLessons(monday, lessons, [ev('Klassenfahrt', '2026-10-30T12:10', '2026-11-02T09:30', 'Für: Anna')], {}, persons).map(l => l.summary), ['Anna: E1']);
  // Reflection days must not hide lessons, including multi-day and timed entries.
  for (const title of ['Anna: Reflitage', 'Anna: Refli-Tage', 'Anna: Refli Tage']) {
    const reflection = ev(title, '2026-11-02T00:00', '2026-11-06T00:00', '', true);
    assert.equal(schoolLessons(monday, lessons, [reflection], {}, persons).length, 2, title);
    assert.equal(schoolLessons(monday, lessons, [{ ...reflection, allDay: false }], {}, persons).length, 2, title);
    assert.deepEqual(schoolLessons(monday, lessons, [reflection, exam], {}, persons).map(l => l.summary), ['Anna: E1']);
    assert.equal(schoolLessons(monday, lessons, [reflection], { school: {} }, persons).length, 0);
  }
  // Any appointment of the same person overrides the lesson; others' and general school events do not
  assert.deepEqual(schoolLessons(monday, lessons, [ev('Kieferorthopäde', '2026-11-02T10:00', '2026-11-02T10:30', 'Für: Anna')], {}, persons).map(l => l.summary), ['Anna: M1']);
  assert.equal(schoolLessons(monday, lessons, [ev('Zahnarzt', '2026-11-02T08:00', '2026-11-02T09:00', 'Für: Ben')], {}, persons).length, 2);
  assert.equal(schoolLessons(monday, lessons, [ev('Schule: Tag der Information', '2026-11-02T08:00', '2026-11-02T12:00')], {}, persons).length, 2);
  // A one-day all-day reminder does not cancel school
  assert.equal(schoolLessons(monday, lessons, [ev('Anna: Frist Kurswahl', '2026-11-02T00:00', '2026-11-03T00:00', '', true)], {}, persons).length, 2);
  assert.equal(lessonTitle('Anna: M1', ['Anna']), 'M1');
  assert.equal(lessonTitle('Schule: M1', ['Anna']), 'Schule: M1');
});

test('event symbols: recognised from the title or chosen', async () => {
  const { eventKind, kindFromTitle } = await import('../src/services/calendar/eventKinds.ts');
  const { readMeta, writeMeta } = await import('../src/services/calendar/eventMeta.ts');
  const cases = {
    'Anna: Klausur Mathematik (M1)': 'exam', 'Zahnarzt': 'doctor', 'RA Arzt': 'doctor', 'Kinderarzt U10': 'doctor',
    'Oma Geburtstag': 'birthday', 'Schule: Zeugniskonferenzen (unterrichtsfrei)': 'free', 'Schule: beweglicher Ferientag (unterrichtsfrei)': 'free',
    'Schule: Zeugnisausgabe': 'certificate', 'Anna: Frist Abwahl Kurse': 'deadline', 'Anna: Berufspraktikum (Jg. 10)': 'work',
    'Schule: Elternsprechtag': 'parents', 'Schule: SEB-Sitzung': 'parents', 'Anna: Wettbewerb Mathe ohne Grenzen': 'sport',
    'Anna: Reflitage': 'trip', 'Schule: Wandertag': 'trip', 'White Horse Theatre (MSS 10-12)': 'culture', 'Schule: Bandfestival': 'culture',
    "Schule: Girls' and Boys' Day / Aktion Tagwerk": 'work', 'Friseur': 'haircut', 'Schule: Homeschooling (Teamtag)': 'school',
    'Einkaufen': 'shopping', 'Tag der Information': undefined,
  };
  for (const [title, kind] of Object.entries(cases)) assert.equal(kindFromTitle(title), kind, title);
  assert.equal(eventKind('Zahnarzt', 'party'), 'party');
  assert.equal(eventKind('Zahnarzt', 'none'), undefined);
  assert.equal(eventKind('Zahnarzt', 'unknown'), 'doctor');
  assert.equal(readMeta('Notiz\nSymbol: doctor').symbol, 'doctor');
  assert.equal(readMeta('Notiz\nSymbol: doctor').notes, 'Notiz');
  assert.equal(writeMeta({ notes: 'Notiz', persons: ['Anna'], symbol: 'doctor' }), 'Notiz\nSymbol: doctor\nFür: Anna');
});

test('week view start: yesterday, today or Monday, moving in whole weeks', async () => {
  const { weekViewStart, ymd } = await import('../src/services/calendar/dates.ts');
  const today = new Date(2026, 9, 24); // Saturday
  assert.equal(ymd(weekViewStart(today, today, 'yesterday')), '2026-10-23');
  assert.equal(ymd(weekViewStart(today, today, 'today')), '2026-10-24');
  assert.equal(ymd(weekViewStart(today, today, 'monday')), '2026-10-19');
  // A tapped day inside the window keeps it; the next window starts a week later
  assert.equal(ymd(weekViewStart(new Date(2026, 9, 28), today, 'today')), '2026-10-24');
  assert.equal(ymd(weekViewStart(new Date(2026, 9, 31), today, 'today')), '2026-10-31');
  assert.equal(ymd(weekViewStart(new Date(2026, 9, 20), today, 'yesterday')), '2026-10-16');
});

test('year dates: clock changes, seasons, moon phases and customs', () => {
  const on = (year, name) => yearDates(year).filter(d => d.de.startsWith(name)).map(d => d.date);
  assert.deepEqual(on(2026, 'Zeitumstellung'), ['2026-03-29', '2026-10-25']);
  assert.deepEqual(on(2027, 'Zeitumstellung'), ['2027-03-28', '2027-10-31']);
  // Equinoxes and solstices 2026 (UTC): 20.3. 14:46, 21.6. 08:24, 23.9. 00:05, 21.12. 20:50, within a few minutes
  const expected = [Date.UTC(2026, 2, 20, 14, 46), Date.UTC(2026, 5, 21, 8, 24), Date.UTC(2026, 8, 23, 0, 5), Date.UTC(2026, 11, 21, 20, 50)];
  seasonStarts(2026).forEach((d, i) => assert.ok(Math.abs(d.getTime() - expected[i]) < 5 * 60_000, `season ${i}: ${d.toISOString()}`));
  // Full moon 26.10.2026 about 04:12 UTC, new moon 10.10.2026 about 15:50 UTC
  const october = moonPhases(2026).filter(m => m.date.getUTCMonth() === 9);
  assert.deepEqual(october.map(m => `${m.phase} ${m.date.getUTCDate()}`), ['new 10', 'full 26']);
  assert.ok(Math.abs(october[1].date.getTime() - Date.UTC(2026, 9, 26, 4, 12)) < 10 * 60_000);
  assert.equal(moonPhases(2026).filter(m => m.phase === 'full').length, 13);
  assert.deepEqual(on(2026, 'Rosenmontag'), ['2026-02-16']);
  assert.deepEqual(on(2027, 'Rosenmontag'), ['2027-02-08']);
  assert.deepEqual(on(2026, 'Muttertag'), ['2026-05-10']);
  assert.deepEqual(on(2026, 'Erntedank'), ['2026-10-04']);
  assert.deepEqual(yearDates(2026).filter(d => d.de.endsWith('Advent')).map(d => d.date), ['2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20']);
  // 24 December on a Sunday is itself the fourth Advent (2028)
  assert.deepEqual(on(2028, '4. Advent'), ['2028-12-24']);
});


test('ÜL category, legacy LK compatibility and grade support', async () => {
  const { eventKind, hasGrade } = await import('../src/services/calendar/eventKinds.ts');
  assert.equal(eventKind('LK: Mathematik'), 'ul');
  assert.equal(eventKind('ÜL: Mathematik'), 'ul');
  assert.equal(eventKind('ül Englisch'), 'ul');
  assert.equal(eventKind('Schüler'), undefined);
  assert.equal(eventKind('Leistungskontrolle Englisch'), 'ul');
  assert.equal(eventKind('Mathematik', 'lk'), 'ul');
  assert.equal(eventKind('Mathematik', 'ul'), 'ul');
  assert.equal(eventKind('Walk'), undefined);
  assert.equal(hasGrade('ul'), true);
  assert.equal(hasGrade('exam'), true);
  assert.equal(hasGrade('school'), false);
});

test('clearing the last metadata field sends an empty description to HA', async () => {
  const { calendarBackend } = await import('../src/services/calendar/haCalendar.ts');
  const calls = [];
  const backend = calendarBackend({ subscribe() {}, request: async data => { calls.push(data); } });
  await backend.update({ uid: 'exam-1', calendar: 'calendar.school' }, {
    summary: 'Klausur', start: now, end: new Date(+now + 3600000), allDay: false, description: '',
  });
  assert.equal(calls[0].event.description, '');
});

test('a calendar subscription without events is reported, a valid push clears it', async (t) => {
  const { calendarBackend, CALENDAR_SUBSCRIBE_TIMEOUT_MS } = await import('../src/services/calendar/haCalendar.ts');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pushes = new Map();
  const conn = { isConnected: true, request: async () => [], subscribe(msg, onEvent) { pushes.set(msg.entity_id, onEvent); return () => pushes.delete(msg.entity_id); } };
  const backend = calendarBackend(conn);
  const errors = [], received = [];
  const end = new Date(+now + 7 * 86400000);
  const stop = backend.subscribe('calendar.family', now, end, events => received.push(events), reason => errors.push(reason));
  // Silent subscription (HA answered with an error the connection drops)
  t.mock.timers.tick(CALENDAR_SUBSCRIBE_TIMEOUT_MS);
  assert.deepEqual(errors, ['timeout']);
  // A push without an events list
  pushes.get('calendar.family')({ events: null });
  assert.deepEqual(errors, ['timeout', 'no events']);
  pushes.get('calendar.family')({ events: [{ summary: 'Elternabend', start: '2026-10-07T19:00:00+02:00', end: '2026-10-07T20:00:00+02:00' }] });
  assert.equal(received.length, 1);
  assert.equal(received[0][0].summary, 'Elternabend');
  stop();
  assert.equal(pushes.size, 0);

  // A calendar that answers in time is not reported; while offline the check waits
  conn.isConnected = false;
  const late = [];
  const stopLate = backend.subscribe('calendar.family', now, end, () => {}, reason => late.push(reason));
  t.mock.timers.tick(CALENDAR_SUBSCRIBE_TIMEOUT_MS);
  assert.deepEqual(late, [], 'no report while disconnected');
  pushes.get('calendar.family')({ events: [] });
  conn.isConnected = true;
  t.mock.timers.tick(CALENDAR_SUBSCRIBE_TIMEOUT_MS * 2);
  assert.deepEqual(late, []);
  stopLate();
});


test('legacy assessment titles display as ÜL and both title prefixes yield the subject', async () => {
  const { assessmentTitle, assessmentSubject } = await import('../src/services/calendar/eventKinds.ts');
  assert.equal(assessmentTitle('LK: Mathematik', 'lk'), 'ÜL: Mathematik');
  assert.equal(assessmentTitle('Anna: LK Englisch'), 'Anna: ÜL Englisch');
  assert.equal(assessmentTitle('ÜL: Englisch', 'ul'), 'ÜL: Englisch');
  assert.equal(assessmentTitle('LK: Mathematik', 'none'), 'LK: Mathematik');
  assert.equal(assessmentSubject('ÜL: Mathematik'), 'Mathematik');
  assert.equal(assessmentSubject('LK: Englisch'), 'Englisch');
});

test('an update clears a removed location; ending a series replaces it by one appointment', async () => {
  const { calendarBackend } = await import('../src/services/calendar/haCalendar.ts');
  const calls = [];
  const backend = calendarBackend({ subscribe() {}, request: async data => {
    calls.push(data);
    return data.type === 'get_states' ? [{ entity_id: 'calendar.family', attributes: { supported_features: 7 } }] : null;
  } });
  await backend.calendars();
  calls.length = 0;
  const draft = { summary: 'Training', start: now, end: new Date(+now + 3600000), allDay: false, location: '', description: '' };
  const series = { uid: 's1', calendar: 'calendar.family', rrule: 'FREQ=WEEKLY', recurrenceId: '20261007T190000', location: 'Halle' };
  await backend.update(series, draft, 'this');
  assert.equal(calls[0].type, 'calendar/event/update');
  assert.equal(calls[0].event.location, '');
  await backend.update(series, { ...draft, rrule: 'FREQ=DAILY' }, 'all');
  assert.equal(calls[1].type, 'calendar/event/update');
  await backend.update(series, draft, 'all');
  assert.deepEqual(calls.slice(2).map(c => c.type), ['calendar/event/create', 'calendar/event/delete']);
  assert.equal(calls[3].uid, 's1');
});
