import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Clock3, Circle, MapPin, Moon, Plus, Repeat, Search, Settings2, Sparkles, Sun, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { addDays, addMonths, hhmm, isoWeek, minutesOfDay, monthGrid, parseYmd, startOfDay, startOfWeek, weekViewStart, ymd } from '../../services/calendar/dates';
import { dayMinutes } from '../../services/calendar/dayMinutes';
import { canEditEvent, type CalEvent } from '../../services/calendar/haCalendar';
import { gradeTone, personInitials, readMeta } from '../../services/calendar/eventMeta';
import { buildProfiles, loadLocalSamples } from '../../services/calendar/learning';
import { loadCalendarPrefs, saveCalendarPrefs, type CalendarPrefs } from '../../services/calendar/prefs';
import { refreshSchoolHolidays, schoolHolidays } from '../../services/calendar/schoolHolidays';
import { assessmentTitle, eventKind, hasGrade } from '../../services/calendar/eventKinds';
import { lessonTitle, schoolLessons } from '../../services/calendar/timetable';
import EventIcon from './EventIcon';
import MonthArt from './MonthArt';
import ImmichPictures, { useImmichPictures } from './ImmichPictures';
import MonthPictures, { useMonthPictures } from './MonthPictures';
import { calendarColor, indexByDay, layoutDay, makeMarks, type DayMarks } from './calendarModel';
import EventEditor, { type EditorRequest } from './EventEditor';
import RegionPicker from './RegionPicker';
import { useCalendarData } from './useCalendarData';
import { redundantHoliday } from '../../services/calendar/presentation';
import { publicHolidays } from '../../services/calendar/holidays';
import { useModalDialog } from '../useModalDialog';
import './CalendarView.css';

interface Props {
  onClose: () => void;
  /** The page around the calendar already says that the connection is lost. */
  connectionShown?: boolean;
}

type View = CalendarPrefs['view'];
const HOUR_PX = 56;
const EXAM_COLORS = ['#f97316', '#ef4444', '#eab308', '#22c55e', '#a855f7', '#ec4899'];
const PERSON_COLORS = ['#f59e0b', '#8b5cf6', '#10b981', '#ef4444', '#3b82f6', '#ec4899'];


export default function CalendarView({ onClose, connectionShown = false }: Props) {
  const { language, t } = useLanguage();
  const [prefs, setPrefs] = useState<CalendarPrefs>(loadCalendarPrefs);
  const [focus, setFocus] = useState(() => startOfDay(new Date()));
  const [today, setToday] = useState(() => startOfDay(new Date()));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editor, setEditor] = useState<EditorRequest | null>(null);
  const [schoolVersion, setSchoolVersion] = useState(0);
  const view = prefs.view;
  const [query, setQuery] = useState('');
  const [dayOpen, setDayOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const calendarRoot = useRef<HTMLDivElement>(null);
  const setupCard = useRef<HTMLDivElement>(null);
  // A closing editor or panel can take the focused element with it. Runs before the dialog hook, so a calendar
  // opened without a focused control (start page, touch in Safari) shows no ring around its close button.
  useEffect(() => {
    if (!editor && !dayOpen && !settingsOpen && document.activeElement === document.body) calendarRoot.current?.focus({ preventScroll: true });
  }, [editor, dayOpen, settingsOpen]);
  // Always on, also under the editor: switching it off there would send the focus back to the board.
  useModalDialog(calendarRoot, true, onClose, { escape: false });
  useModalDialog(setupCard, !prefs.setupDone, onClose, { escape: false });

  // A wall calendar returns to today after three minutes without interaction.
  // Do not navigate away while the user is composing or editing an appointment.
  useEffect(() => {
    const root = calendarRoot.current;
    if (!root || editor) return;
    let timer: ReturnType<typeof setTimeout>;
    let deadline = 0;
    const returnToNow = () => {
      const time = new Date();
      const day = startOfDay(time);
      setFocus(day);
      setToday(day);
      setNow(time);
      const weekScroll = root.querySelector<HTMLElement>('.cal-week-scroll');
      if (weekScroll) weekScroll.scrollTop = 6 * HOUR_PX;
    };
    const reset = () => {
      clearTimeout(timer);
      deadline = Date.now() + 3 * 60 * 1000;
      timer = setTimeout(returnToNow, 3 * 60 * 1000);
    };
    const resume = () => { if (!document.hidden && Date.now() >= deadline) returnToNow(); };
    const events = ['pointerdown', 'keydown', 'input', 'wheel', 'scroll'];
    for (const event of events) root.addEventListener(event, reset, { capture: true, passive: true });
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    reset();
    return () => {
      clearTimeout(timer);
      for (const event of events) root.removeEventListener(event, reset, true);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [editor]);

  const monthPictures = useMonthPictures();
  const immich = useImmichPictures(!!prefs.immichEnabled, prefs.immichInterval ?? 30);
  const picture = immich.photo?.current ?? monthPictures.pictures[focus.getMonth()];
  const photoHeader = !!picture && ['header', 'both'].includes(prefs.picturePlacement);
  const photoBackground = !!picture && ['background', 'both'].includes(prefs.picturePlacement);
  const decorativePhoto = (className: string) => <div className={className} aria-hidden="true">
    <img key={picture} className={immich.photo ? 'cal-photo-enter' : undefined} src={picture} alt="" style={{ objectFit: prefs.pictureFit }} />
  </div>;

  const updatePrefs = useCallback((patch: Partial<CalendarPrefs>) => {
    setPrefs(prev => {
      const next = { ...prev, ...patch };
      saveCalendarPrefs(next);
      return next;
    });
  }, []);

  // Follow the local date at midnight and immediately after a suspended tab resumes.
  useEffect(() => {
    let previousDay = ymd(new Date());
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const time = new Date();
      const day = startOfDay(time);
      const dayKey = ymd(day);
      setNow(time);
      setToday(current => ymd(current) === dayKey ? current : day);
      if (dayKey !== previousDay) {
        const oldDay = previousDay;
        setFocus(current => ymd(current) === oldDay ? day : current);
        previousDay = dayKey;
      }
      const midnight = new Date(time);
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, Math.max(1, Math.min(30000, midnight.getTime() - time.getTime())));
    };
    const resume = () => { if (!document.hidden) refresh(); };
    refresh();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, []);

  useEffect(() => {
    for (const region of prefs.regions) {
      refreshSchoolHolidays(region).then(changed => { if (changed) setSchoolVersion(v => v + 1); });
    }
  }, [prefs.regions]);

  // One subscription per focused year (with a margin for month grids and weeks at the edges)
  const year = focus.getFullYear();
  const rangeStart = useMemo(() => addDays(new Date(year, 0, 1), -14), [year]);
  const rangeEnd = useMemo(() => addDays(new Date(year + 1, 0, 1), 14), [year]);
  const { backend, calendars, events: loadedEvents, status, refresh, failingCalendars, offlineSince } = useCalendarData(rangeStart, rangeEnd, prefs.hiddenCalendars);
  const compactMonth = useMediaQuery(COMPACT_MONTH_QUERY);
  const everything = useMemo(() => loadedEvents.map(e => ({ ...e, summary: assessmentTitle(e.summary, readMeta(e.description).symbol) })), [loadedEvents]);
  const holidayNames = useMemo(() => {
    const names = new Map<string, Set<string>>();
    if (prefs.showPublicHolidays) for (const y of [year - 1, year, year + 1]) for (const region of prefs.regions) for (const h of publicHolidays(y, region)) {
      const day = names.get(h.date) ?? new Set<string>(); day.add(h.name); names.set(h.date, day);
    }
    return names;
  }, [year, prefs.regions, prefs.showPublicHolidays]);
  // Timetable lessons are no appointments: they only appear in the day list on school days
  const allEvents = useMemo(() => everything.filter(e => !readMeta(e.description).timetable
    && !redundantHoliday(e, calendars, [...(holidayNames.get(ymd(e.start)) ?? [])].join(' · '))), [everything, calendars, holidayNames]);
  const allLessons = useMemo(() => everything.filter(e => readMeta(e.description).timetable), [everything]);
  // People: named in events ("Für: ...") plus those added on this device
  const persons = useMemo(() => {
    const names = new Set(prefs.persons);
    for (const e of everything) for (const p of readMeta(e.description).persons) names.add(p);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [everything, prefs.persons]);
  const personsOf = useCallback((e: CalEvent) => readMeta(e.description, e.summary, persons).persons, [persons]);
  const activeFilter = useMemo(() => prefs.personFilter.filter(p => persons.includes(p)), [prefs.personFilter, persons]);
  // With a person filter, events for nobody in particular (whole family, school days) stay visible
  const events = useMemo(() => activeFilter.length
    ? allEvents.filter(e => { const ps = personsOf(e); return !ps.length || ps.some(p => activeFilter.includes(p)); })
    : allEvents, [allEvents, activeFilter, personsOf]);
  const lessonsByDay = useMemo(() => indexByDay(activeFilter.length
    ? allLessons.filter(e => personsOf(e).some(p => activeFilter.includes(p)))
    : allLessons), [allLessons, activeFilter, personsOf]);
  const personColor = useCallback((name: string) => PERSON_COLORS[Math.max(0, persons.indexOf(name)) % PERSON_COLORS.length], [persons]);
  const calendarIds = useMemo(() => calendars.map(c => c.entityId), [calendars]);
  const writable = useMemo(() => calendars.filter(c => c.canCreate), [calendars]);

  const byDay = useMemo(() => indexByDay(events), [events]);
  const school = useMemo(
    () => Object.fromEntries(prefs.regions.map(r => [r, schoolHolidays(r)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prefs.regions, schoolVersion],
  );
  const marksOf = useMemo(
    () => makeMarks([year - 1, year, year + 1], prefs.regions, prefs.showPublicHolidays, school, prefs.showSchoolHolidays, prefs.showYearDates, language.startsWith('en') ? 'en' : 'de'),
    [year, prefs.regions, prefs.showPublicHolidays, prefs.showSchoolHolidays, prefs.showYearDates, school, language],
  );
  // School days for the timetable: holidays of the home state (the first one chosen), whatever is displayed
  const schoolDayMarksOf = useMemo(
    () => makeMarks([year - 1, year, year + 1], prefs.regions.slice(0, 1), true, school, true),
    [year, prefs.regions, school],
  );
  const lessonsFor = useCallback((day: Date) => (prefs.showTimetable
    ? schoolLessons(day, lessonsByDay.get(ymd(day)) ?? [], allEvents, schoolDayMarksOf(ymd(day)), personsOf)
    : []), [prefs.showTimetable, lessonsByDay, allEvents, schoolDayMarksOf, personsOf]);
  const profiles = useMemo(() => buildProfiles([
    ...loadLocalSamples().map(sample => ({ ...sample, summary: assessmentTitle(sample.summary) })),
    ...events.map(e => ({ summary: e.summary, start: e.allDay ? ymd(e.start) : e.start.toISOString(), end: e.allDay ? ymd(e.end) : e.end.toISOString(), allDay: e.allDay, calendar: e.calendar, location: e.location })),
  ]), [events]);

  const fmt = useMemo(() => ({
    month: new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric' }),
    monthName: new Intl.DateTimeFormat(language, { month: 'long' }),
    dayLong: new Intl.DateTimeFormat(language, { weekday: 'long', day: 'numeric', month: 'long' }),
    dayShort: new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' }),
    weekdayShort: new Intl.DateTimeFormat(language, { weekday: 'short' }),
    weekdayNarrow: new Intl.DateTimeFormat(language, { weekday: 'narrow' }),
  }), [language]);
  const weekdayLabels = useMemo(() => {
    const monday = startOfWeek(new Date());
    return Array.from({ length: 7 }, (_, i) => fmt.weekdayShort.format(addDays(monday, i)).replace('.', ''));
  }, [fmt]);

  const lost = connectionShown ? null : offlineSince;
  const lostTime = lost && `${ymd(lost) === ymd(today) ? '' : `${fmt.dayLong.format(lost)}, `}${hhmm(minutesOfDay(lost))}`;

  const navigate = useCallback((dir: -1 | 1) => {
    setFocus(prev => view === 'year' ? addMonths(prev, 12 * dir) : view === 'month' ? addMonths(prev, dir) : addDays(prev, 7 * dir));
  }, [view]);

  const openNew = useCallback((date: Date, startMinutes?: number, allDay?: boolean) => {
    setEditor({ date, startMinutes, allDay });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editor || dayOpen || !prefs.setupDone || (e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
      if (e.key === 'Escape') { settingsOpen ? setSettingsOpen(false) : onClose(); }
      else if (e.key === 'ArrowLeft') navigate(-1);
      else if (e.key === 'ArrowRight') navigate(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, dayOpen, navigate, onClose, settingsOpen, prefs.setupDone]);

  // Horizontal swipe changes the period (week view keeps vertical scrolling)
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const onPointerDown = (e: ReactPointerEvent) => { if (e.pointerType !== 'mouse') swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; };
  const onPointerUp = (e: ReactPointerEvent) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) navigate(dx < 0 ? 1 : -1);
  };

  const title = view === 'year' ? String(year)
    : view === 'month' ? fmt.month.format(focus)
    : view === 'agenda' ? t('calendar.sevenDays', { start: fmt.dayShort.format(focus), end: fmt.dayShort.format(addDays(focus, 6)) })
    : (() => {
      const ws = weekViewStart(focus, today, prefs.weekStart), we = addDays(ws, 6);
      const weeks = isoWeek(ws) === isoWeek(we) ? `${isoWeek(ws)}` : `${isoWeek(ws)}–${isoWeek(we)}`;
      return `${t('calendar.weekShort')} ${weeks} · ${fmt.dayShort.format(ws)} – ${fmt.dayShort.format(we)} ${we.getFullYear()}`;
    })();

  const kindOf = useCallback((e: CalEvent) => eventKind(e.summary, readMeta(e.description).symbol), []);
  const examMarked = useCallback((e: CalEvent) => prefs.highlightExams && hasGrade(kindOf(e)), [prefs.highlightExams, kindOf]);
  const colorOf = (e: CalEvent) => (examMarked(e) ? prefs.examColor : calendarColor(calendarIds, e.calendar));
  const timeLabel = (e: CalEvent) => e.allDay ? t('calendar.allDay') : `${hhmm(minutesOfDay(e.start))}–${hhmm(minutesOfDay(e.end))}`;
  const editable = (e: CalEvent) => canEditEvent(calendars.find(c => c.entityId === e.calendar), e);
  const gradeBadge = (e: CalEvent) => {
    const points = hasGrade(kindOf(e)) ? readMeta(e.description).grade : undefined;
    const ps = personsOf(e);
    return (
      <>
        {ps.map(p => <span key={p} className="cal-person-badge" style={{ background: personColor(p) }} title={p}>{personInitials(p, persons)}</span>)}
        {points !== undefined && <span className={`cal-grade-badge ${gradeTone(points)}`} title={t('calendar.grade')}>{points}</span>}
      </>
    );
  };
  const openEvent = (e: CalEvent) => setEditor({ date: startOfDay(e.start), event: e, readOnly: !editable(e) });

  const focusedEvents = byDay.get(ymd(focus)) ?? [];
  const nextEvent = focusedEvents.filter(e => !e.allDay && e.end > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
  const agendaDays = Array.from({ length: 7 }, (_, i) => addDays(focus, i));
  const search = query.trim().toLocaleLowerCase(language);
  const matchesSearch = (e: CalEvent) => !search || [e.summary, e.location, ...personsOf(e)].join(' ').toLocaleLowerCase(language).includes(search);
  const eventCard = (e: CalEvent) => (
    <button type="button" className={`cal-agenda-item${examMarked(e) ? ' exam' : ''}`} onClick={() => { setDayOpen(false); openEvent(e); }} style={{ ['--event-color' as string]: colorOf(e) }}>
      <span className="cal-agenda-time">{timeLabel(e)}</span>
      <span className="cal-agenda-title"><EventIcon kind={kindOf(e)} size={16} />{e.summary}{gradeBadge(e)}
        {(e.rrule || e.recurrenceId) && <Repeat size={13} aria-label={t('calendar.repeats')} />}
      </span>
      {e.location && <span className="cal-agenda-loc"><MapPin size={12} aria-hidden="true" /> {e.location}</span>}
    </button>
  );
  const dayPanel = (
    <aside className="cal-agenda" aria-label={fmt.dayLong.format(focus)}>
      {!picture && <MonthArt month={focus.getMonth()} label={fmt.monthName.format(focus)} />}
      <div className="cal-agenda-head">
        <div>
          <div className="cal-agenda-date">{fmt.dayLong.format(focus)}</div>
          {ymd(focus) === ymd(today) && <div className="cal-agenda-sub">{t('calendar.today')}</div>}
        </div>
        {writable.length > 0 && (
          <button type="button" className="cal-btn cal-btn-primary" onClick={() => { setDayOpen(false); openNew(focus); }}>
            <Plus size={18} aria-hidden="true" /> {t('calendar.add')}
          </button>
        )}
      </div>
      {nextEvent && <section className="cal-next">
        <div className="cal-section-label"><Clock3 size={14} />{t(nextEvent.start <= now ? 'calendar.ongoing' : 'calendar.nextEvent')}</div>
        {eventCard(nextEvent)}
      </section>}
      <DayMarksList marks={marksOf(ymd(focus))} />
      {prefs.showTimetable && (() => {
        const lessons = lessonsFor(focus);
        if (!lessons.length) return null;
        const who = [...new Set(lessons.flatMap(personsOf))];
        return (
          <details className="cal-timetable" open={prefs.timetableExpanded} onToggle={e => { const expanded = e.currentTarget.open; if (expanded !== prefs.timetableExpanded) updatePrefs({ timetableExpanded: expanded }); }}>
            <summary className="cal-timetable-title">{t('calendar.timetable')} · {lessons.length}{who.length ? ` · ${who.join(', ')}` : ''}</summary>
            {lessons.map(l => (
              <button type="button" key={`${l.uid}|${l.recurrenceId}|${l.start.getTime()}`} className="cal-lesson" onClick={() => { setDayOpen(false); openEvent(l); }}
                style={{ ['--event-color' as string]: personsOf(l)[0] ? personColor(personsOf(l)[0]) : 'var(--muted)' }}>
                <span className="cal-lesson-time">{hhmm(minutesOfDay(l.start))}–{hhmm(minutesOfDay(l.end))}</span>
                <span className="cal-lesson-title">{lessonTitle(l.summary, persons)}</span>
                {readMeta(l.description).notes && <span className="cal-lesson-notes">{readMeta(l.description).notes}</span>}
              </button>
            ))}
          </details>
        );
      })()}
      <div className="cal-section-label">{t('calendar.daySchedule')}</div>
      <ul className="cal-agenda-list">
        {focusedEvents.map(e => <li key={`${e.calendar}|${e.uid}|${e.recurrenceId}|${e.start.getTime()}`}>{eventCard(e)}</li>)}
      </ul>
      {!(byDay.get(ymd(focus))?.length) && <p className="cal-empty">{t('calendar.noEvents')}</p>}
    </aside>
  );

  return (
    <div ref={calendarRoot} tabIndex={-1} className={`cal-overlay${photoBackground ? ' cal-with-photo-background' : ''}`} style={{ ['--exam-color' as string]: prefs.examColor, ['--cal-photo-opacity' as string]: Math.max(10, Math.min(70, Number(prefs.pictureOpacity) || 40)) / 100 }} role="dialog" aria-modal="true" aria-label={t('calendar.title')}>
      {photoBackground && decorativePhoto('cal-photo-background')}
      <header className={`cal-header${photoHeader ? ' cal-photo-header ' + prefs.pictureSize : ''}`}>
        {photoHeader && decorativePhoto('cal-photo-header-image')}
        <button type="button" className="cal-icon-btn" onClick={onClose} aria-label={t('calendar.close')}><X size={22} /></button>
        <div className="cal-nav">
          <button type="button" className="cal-icon-btn" onClick={() => navigate(-1)} aria-label={t('calendar.previous')}><ChevronLeft size={24} /></button>
          <h2 className="cal-title">{title}</h2>
          <button type="button" className="cal-icon-btn" onClick={() => navigate(1)} aria-label={t('calendar.next')}><ChevronRight size={24} /></button>
        </div>
        <button type="button" className="cal-btn" onClick={() => setFocus(today)}>{t('calendar.today')}</button>
        <div className="cal-segment" role="tablist">
          {(['year', 'month', 'week', 'agenda'] as View[]).map(v => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'active' : ''} onClick={() => { updatePrefs({ view: v }); if (v === 'agenda') setFocus(today); }}>
              {t(`calendar.view.${v}`)}
            </button>
          ))}
        </div>
        <button type="button" className={`cal-icon-btn${settingsOpen ? ' active' : ''}`} onClick={() => setSettingsOpen(o => !o)} aria-label={t('calendar.settings')}><Settings2 size={20} /></button>
      </header>

      {persons.length > 0 && (
        <div className="cal-persons" role="group" aria-label={t('calendar.personFilter')}>
          <button type="button" aria-pressed={!activeFilter.length} className={!activeFilter.length ? 'active' : ''} onClick={() => updatePrefs({ personFilter: [] })}>{t('calendar.everyone')}</button>
          {persons.map(p => (
            <button type="button" key={p} className={activeFilter.includes(p) ? 'active' : ''} aria-pressed={activeFilter.includes(p)}
              onClick={() => updatePrefs({ personFilter: activeFilter.includes(p) ? activeFilter.filter(x => x !== p) : [...activeFilter, p] })}>
              <span className="cal-swatch" style={{ background: personColor(p) }} /> {p}
            </button>
          ))}
        </div>
      )}

      {status !== 'ready' && (
        <div className="cal-status">{status === 'offline' || lost ? t('calendar.offline') : t('calendar.loading')}</div>
      )}
      {status === 'ready' && lostTime && <div className="cal-status" role="status">{t('calendar.connectionLost', { time: lostTime })}</div>}
      {status === 'ready' && !writable.length && <div className="cal-status">{t('calendar.noWritable')}</div>}
      {backend && !backend.live && <div className="cal-status cal-status-demo">{t('calendar.demo')}</div>}
      {status === 'ready' && failingCalendars.map(c => (
        <div key={c.entityId} className="cal-status" role="status">{t('calendar.loadFailed', { name: c.name })}</div>
      ))}

      {view !== 'year' && picture && prefs.picturePlacement === 'banner' && <figure className={`cal-picture-banner ${prefs.pictureSize}`}>
        <img key={picture} className={immich.photo ? 'cal-photo-enter' : undefined} src={picture} alt={immich.photo ? t('calendar.immichPhoto') : fmt.monthName.format(focus)} style={{ objectFit: prefs.pictureFit }} />
        <figcaption>{fmt.monthName.format(focus)}</figcaption>
      </figure>}
      <div className={`cal-body cal-body-${view}`} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => { swipe.current = null; }}>
        <main className="cal-main">
          {view === 'agenda' && <div className="cal-agenda-view">
            <div className="cal-search-wrap">
              <label className="cal-search"><Search size={18} aria-hidden="true" /><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('calendar.search')} aria-label={t('calendar.search')} />
                {query && <button type="button" className="cal-icon-btn" aria-label={t('calendar.clearSearch')} onClick={() => setQuery('')}><X size={16} /></button>}
              </label>
              <p className="cal-muted cal-settings-note">{t('calendar.searchScope')}</p>
            </div>
            <div className="cal-agenda-days">
              {search && !agendaDays.some(day => (byDay.get(ymd(day)) ?? []).some(matchesSearch)) && <p role="status" className="cal-empty">{t('calendar.noMatches')}</p>}
              {agendaDays.map(day => {
                const list = (byDay.get(ymd(day)) ?? []).filter(matchesSearch);
                if (search && !list.length) return null;
                return <section className={`cal-agenda-day${ymd(day) === ymd(today) ? ' today' : ''}`} key={ymd(day)}>
                  <div className="cal-agenda-day-head"><h3>{fmt.dayLong.format(day)}{ymd(day) === ymd(today) && <span className="cal-today-tag">{t('calendar.today')}</span>}</h3>
                    {writable.length > 0 && <button type="button" className="cal-icon-btn" aria-label={`${t('calendar.add')} · ${fmt.dayLong.format(day)}`} onClick={() => openNew(day)}><Plus size={18} /></button>}
                  </div>
                  <DayMarksList marks={marksOf(ymd(day))} />
                  <ul className="cal-agenda-list">{list.map(e => <li key={`${e.calendar}|${e.uid}|${e.recurrenceId}|${e.start.getTime()}`}>{eventCard(e)}</li>)}</ul>
                  {!list.length && <p className="cal-empty">{t('calendar.noEvents')}</p>}
                </section>;
              })}
            </div>
          </div>}
          {view === 'year' && (
            <YearView examMarked={examMarked} year={year} today={today} focus={focus} byDay={byDay} marksOf={marksOf} fmt={fmt} weekdayLabels={weekdayLabels}
              onMonth={d => { setFocus(d); updatePrefs({ view: 'month' }); }}
              onDay={d => { setFocus(d); updatePrefs({ view: 'month' }); }} />
          )}
          {view === 'month' && (
            <div className="cal-month">
              <div className="cal-weekdays">{weekdayLabels.map(w => <div key={w}>{w}</div>)}</div>
              <div className="cal-month-grid">
                {monthGrid(focus.getFullYear(), focus.getMonth()).map(day => {
                  const key = ymd(day);
                  const marks = marksOf(key);
                  const list = byDay.get(key) ?? [];
                  const schoolStart = marks.school && (marks.school.start === key || day.getDay() === 1 || day.getDate() === 1);
                  const cls = ['cal-day',
                    day.getMonth() !== focus.getMonth() && 'other',
                    key === ymd(today) && 'today',
                    key === ymd(focus) && 'selected',
                    marks.holiday && 'holiday',
                    marks.school && 'school',
                    list.some(examMarked) && 'exam-day',
                    (day.getDay() === 0 || day.getDay() === 6) && 'weekend',
                  ].filter(Boolean).join(' ');
                  return (
                    <div key={key} className={cls} role="button" tabIndex={0}
                      aria-label={compactMonth && list.length ? `${fmt.dayLong.format(day)}${marks.holiday ? `, ${marks.holiday}` : ''}, ${t('calendar.dayEventCount', { count: list.length })}` : undefined}
                      onClick={() => { if (key === ymd(focus) && writable.length && !list.length) openNew(day); else setFocus(day); }}
                      onDoubleClick={() => writable.length && openNew(day)}
                      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setFocus(day); } }}>
                      <div className="cal-day-top">
                        <span className="cal-day-num">{day.getDate()}</span>
                        {key === ymd(today) && <span className="cal-today-tag">{t('calendar.today')}</span>}
                        {marks.holiday && <span className="cal-day-holiday" title={marks.holiday}>{marks.holiday}</span>}
                      </div>
                      {marks.special && <SpecialLine items={marks.special} />}
                      {schoolStart && !marks.holiday && <span className="cal-day-school" title={marks.school!.name}>{marks.school!.name}</span>}
                      <MonthDayEvents compact={compactMonth} count={list.length} moreLabel={count => t('calendar.moreEvents', { count })} onMore={() => { setFocus(day); setDayOpen(true); }}>
                        {list.map(e => compactMonth ? (
                          <span key={`${e.calendar}|${e.uid}|${e.recurrenceId}|${e.start.getTime()}`}
                            className={`cal-chip-bar${e.allDay ? ' all-day' : ''}${examMarked(e) ? ' exam' : ''}`} style={{ ['--event-color' as string]: colorOf(e) }} />
                        ) : (
                          <button type="button" key={`${e.calendar}|${e.uid}|${e.recurrenceId}|${e.start.getTime()}`}
                            className={`cal-chip${e.allDay ? ' all-day' : ''}${examMarked(e) ? ' exam' : ''}`} style={{ ['--event-color' as string]: colorOf(e) }}
                            onClick={ev => { ev.stopPropagation(); setFocus(day); openEvent(e); }}>
                            {!e.allDay && <span className="cal-chip-time">{hhmm(minutesOfDay(e.start))}</span>}
                            <EventIcon kind={kindOf(e)} size={12} />
                            <span className="cal-chip-title">{e.summary}</span>
                            {gradeBadge(e)}
                          </button>
                        ))}
                      </MonthDayEvents>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {view === 'week' && (
            <WeekView weekStart={weekViewStart(focus, today, prefs.weekStart)} lessonsFor={lessonsFor} lessonColor={l => (personsOf(l)[0] ? personColor(personsOf(l)[0]) : 'var(--muted)')} lessonLabel={l => lessonTitle(l.summary, persons)} kindOf={kindOf} examMarked={examMarked} gradeBadge={gradeBadge} focus={focus} today={today} byDay={byDay} marksOf={marksOf} fmt={fmt} colorOf={colorOf}
              canCreate={writable.length > 0} onSelect={setFocus} onCreate={openNew} onOpen={openEvent} allDayLabel={t('calendar.allDay')} todayLabel={t('calendar.today')} />
          )}
        </main>
        {(view === 'month' || view === 'week') && !dayOpen && dayPanel}
      </div>

      {writable.length > 0 && (
        <button type="button" className="cal-fab" onClick={() => { setDayOpen(false); openNew(focus); }} aria-label={t('calendar.add')}><Plus size={30} /></button>
      )}

      {dayOpen && <DayDialog label={t('calendar.dayOverview')} closeLabel={t('calendar.close')} onClose={() => setDayOpen(false)}>{dayPanel}</DayDialog>}

      {settingsOpen && <div className="cal-settings-backdrop" aria-hidden="true" onPointerDown={() => setSettingsOpen(false)} />}
      {settingsOpen && (
        <div className="cal-settings" role="dialog" aria-label={t('calendar.settings')}>
          <div className="cal-settings-head">
            <h3>{t('calendar.settings')}</h3>
            <button type="button" className="cal-icon-btn cal-settings-close" onClick={() => setSettingsOpen(false)} aria-label={t('calendar.close')}><X size={24} /></button>
          </div>
          <label className="cal-field">{t('calendar.picturePlacement')}<select aria-label={t('calendar.picturePlacement')} value={prefs.picturePlacement} onChange={e => updatePrefs({ picturePlacement: e.target.value as CalendarPrefs['picturePlacement'] })}>
            {(['banner', 'header', 'background', 'both'] as const).map(mode => <option key={mode} value={mode}>{t('calendar.picturePlacement.' + mode)}</option>)}
          </select></label>
          {['background', 'both'].includes(prefs.picturePlacement) && <label className="cal-field">{t('calendar.pictureOpacity')} · {prefs.pictureOpacity}%
            <input type="range" aria-label={t('calendar.pictureOpacity')} min="10" max="70" step="5" value={prefs.pictureOpacity} onChange={e => updatePrefs({ pictureOpacity: Number(e.target.value) })} />
          </label>}
          <label className="cal-field">{t('calendar.pictureSize')}<select aria-label={t('calendar.pictureSize')} value={prefs.pictureSize} onChange={e => updatePrefs({ pictureSize: e.target.value as CalendarPrefs['pictureSize'] })}>
            <option value="compact">{t('calendar.pictureCompact')}</option><option value="large">{t('calendar.pictureLarge')}</option>
          </select></label>
          <label className="cal-field">{t('calendar.pictureFit')}<select aria-label={t('calendar.pictureFit')} value={prefs.pictureFit} onChange={e => updatePrefs({ pictureFit: e.target.value as CalendarPrefs['pictureFit'] })}>
            <option value="cover">{t('calendar.pictureCover')}</option><option value="contain">{t('calendar.pictureContain')}</option>
          </select></label>
          <ImmichPictures prefs={prefs} onChange={updatePrefs} state={immich} />
          <MonthPictures initialMonth={focus.getMonth()} state={monthPictures} />
          <div className="cal-settings-title">{t('calendar.regions')}</div>
          <RegionPicker prefs={prefs} onChange={updatePrefs} compact />
          <label className="cal-check"><input type="checkbox" checked={prefs.showTimetable} onChange={e => updatePrefs({ showTimetable: e.target.checked })} /> {t('calendar.showTimetable')}</label>
          <div className="cal-settings-title">{t('calendar.weekView')}</div>
          <div className="cal-chips">
            {(['yesterday', 'today', 'monday'] as const).map(mode => (
              <button type="button" key={mode} className={prefs.weekStart === mode ? 'active' : ''} aria-pressed={prefs.weekStart === mode}
                onClick={() => updatePrefs({ weekStart: mode })}>{t(`calendar.weekStart.${mode}`)}</button>
            ))}
          </div>
          <div className="cal-settings-title">{t('calendar.exams')}</div>
          <label className="cal-check"><input type="checkbox" checked={prefs.highlightExams} onChange={e => updatePrefs({ highlightExams: e.target.checked })} /> {t('calendar.highlightExams')}</label>
          {prefs.highlightExams && (
            <div className="cal-color-row" role="group" aria-label={t('calendar.examColor')}>
              {EXAM_COLORS.map(c => (
                <button type="button" key={c} className={`cal-color${prefs.examColor === c ? ' active' : ''}`} style={{ background: c }}
                  aria-label={c} aria-pressed={prefs.examColor === c} onClick={() => updatePrefs({ examColor: c })} />
              ))}
              <label className="cal-color cal-color-custom" title={t('calendar.examColor')}>
                <input type="color" value={prefs.examColor} onChange={e => updatePrefs({ examColor: e.target.value })} />
              </label>
            </div>
          )}
          {calendars.length > 0 && <div className="cal-settings-title">{t('calendar.calendars')}</div>}
          {calendars.map(c => (
            <label key={c.entityId} className="cal-check">
              <input type="checkbox" checked={!prefs.hiddenCalendars.includes(c.entityId)}
                onChange={e => updatePrefs({ hiddenCalendars: e.target.checked ? prefs.hiddenCalendars.filter(id => id !== c.entityId) : [...prefs.hiddenCalendars, c.entityId] })} />
              <span className="cal-swatch" style={{ background: calendarColor(calendarIds, c.entityId) }} /> {c.name}
              {!c.canCreate && <span className="cal-muted"> · {t('calendar.readOnly')}</span>}
            </label>
          ))}
          {writable.length > 1 && (
            <label className="cal-field">
              <span>{t('calendar.defaultCalendar')}</span>
              <select value={prefs.defaultCalendar ?? writable[0].entityId} onChange={e => updatePrefs({ defaultCalendar: e.target.value })}>
                {writable.map(c => <option key={c.entityId} value={c.entityId}>{c.name}</option>)}
              </select>
            </label>
          )}
          <p className="cal-muted cal-settings-note">{t('calendar.sourceNote')}</p>
        </div>
      )}

      {!prefs.setupDone && (
        <div className="cal-editor-backdrop">
          <div ref={setupCard} tabIndex={-1} className="cal-editor cal-setup" role="dialog" aria-label={t('calendar.setupTitle')}>
            <h3>{t('calendar.setupTitle')}</h3>
            <p className="cal-muted">{t('calendar.setupText')}</p>
            <RegionPicker prefs={prefs} onChange={updatePrefs} />
            <div className="cal-editor-actions">
              <span className="cal-muted">{prefs.regions.length ? t('calendar.setupLater') : t('calendar.setupNone')}</span>
              <span className="cal-spacer" />
              <button type="button" className="cal-btn cal-btn-primary cal-btn-large" onClick={() => updatePrefs({ setupDone: true })}>{t('calendar.setupDone')}</button>
            </div>
          </div>
        </div>
      )}

      {editor && backend && (
        <EventEditor request={editor} backend={backend} calendars={writable}
          defaultCalendar={writable.some(c => c.entityId === prefs.defaultCalendar) ? prefs.defaultCalendar! : writable[0]?.entityId}
          calendarColor={id => calendarColor(calendarIds, id)} profiles={profiles}
          lessons={allLessons} persons={persons} defaultPersons={activeFilter} personColor={personColor}
          onClose={() => setEditor(null)}
          onSaved={(date, saved) => {
            setEditor(null);
            refresh();
            if (date) setFocus(startOfDay(date));
            // Names typed in the dialog stay available on this device
            const added = (saved ?? []).filter(p => !prefs.persons.includes(p));
            if (added.length) updatePrefs({ persons: [...prefs.persons, ...added] });
          }} />
      )}
    </div>
  );
}

/** Symbol of a year date: clock change, season, moon phase or custom. */
function SpecialIcon({ item, size }: { item: NonNullable<DayMarks['special']>[number]; size: number }) {
  if (item.kind === 'clock') return <Clock3 size={size} aria-hidden="true" />;
  if (item.kind === 'season') return <Sun size={size} aria-hidden="true" />;
  if (item.kind === 'moon') return item.phase === 'full' ? <Circle size={size} fill="currentColor" aria-hidden="true" /> : <Moon size={size} aria-hidden="true" />;
  return <Sparkles size={size} aria-hidden="true" />;
}

/** Month cell: year dates as one compact line (symbol and name, more on the day). */
function SpecialLine({ items }: { items: NonNullable<DayMarks['special']> }) {
  const names = items.map(x => x.name).join(' · ');
  return (
    <span className="cal-day-special" title={names}>
      {items.map(item => <SpecialIcon key={item.name} item={item} size={11} />)}
      <span className="cal-day-special-text">{names}</span>
    </span>
  );
}

function DayMarksList({ marks }: { marks: DayMarks }) {
  const { language, t } = useLanguage();
  if (!marks.holiday && !marks.school && !marks.special) return null;
  return (
    <div className="cal-marks">
      {marks.holiday && <span className="cal-mark cal-mark-holiday">{marks.holiday}</span>}
      {marks.special?.map(item => (
        <span key={item.name} className="cal-mark cal-mark-special"><SpecialIcon item={item} size={13} /> {item.name}</span>
      ))}
      {marks.school && (
        <span className="cal-mark cal-mark-school">
          {marks.school.name} · {t('calendar.until')} {parseYmd(marks.school.end).toLocaleDateString(language, { day: 'numeric', month: 'numeric' })}
        </span>
      )}
    </div>
  );
}

interface Formats {
  monthName: Intl.DateTimeFormat;
  weekdayShort: Intl.DateTimeFormat;
  dayShort: Intl.DateTimeFormat;
}

function YearView({ examMarked, year, today, focus, byDay, marksOf, fmt, weekdayLabels, onMonth, onDay }: {
  examMarked: (e: CalEvent) => boolean;
  year: number; today: Date; focus: Date; byDay: Map<string, CalEvent[]>; marksOf: (d: string) => DayMarks;
  fmt: Formats; weekdayLabels: string[]; onMonth: (d: Date) => void; onDay: (d: Date) => void;
}) {
  const months = useRef<HTMLDivElement>(null);
  // Phones show one month per row: start where the current one is visible, not at January
  useEffect(() => { months.current?.querySelector('.current')?.scrollIntoView?.({ block: 'nearest' }); }, []);
  return (
    <div className="cal-year" ref={months}>
      {Array.from({ length: 12 }, (_, month) => (
        <section key={month} className={`cal-mini${today.getFullYear() === year && today.getMonth() === month ? ' current' : ''}`}>
          <button type="button" className="cal-mini-title" onClick={() => onMonth(new Date(year, month, 1))}>
            {fmt.monthName.format(new Date(year, month, 1))}
          </button>
          <div className="cal-mini-grid">
            {weekdayLabels.map(w => <span key={w} className="cal-mini-wd">{w.slice(0, 2)}</span>)}
            {monthGrid(year, month).map(day => {
              const key = ymd(day);
              if (day.getMonth() !== month) return <span key={key} className="cal-mini-day other" />;
              const marks = marksOf(key);
              const list = byDay.get(key) ?? [];
              const count = list.length;
              const exam = list.find(examMarked);
              const cls = ['cal-mini-day', exam && 'exam-day',
                key === ymd(today) && 'today', key === ymd(focus) && 'selected',
                marks.holiday && 'holiday', marks.school && 'school', count > 0 && 'busy',
                (day.getDay() === 0 || day.getDay() === 6) && 'weekend'].filter(Boolean).join(' ');
              return (
                <button key={key} type="button" className={cls} onClick={() => onDay(day)}
                  title={[marks.holiday, ...(marks.special ?? []).map(x => x.name), marks.school?.name, exam?.summary, count ? `${count}` : ''].filter(Boolean).join(' · ') || undefined}>
                  {day.getDate()}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function WeekView({ weekStart, lessonsFor, lessonColor, lessonLabel, kindOf, examMarked, gradeBadge, focus, today, byDay, marksOf, fmt, colorOf, canCreate, onSelect, onCreate, onOpen, allDayLabel, todayLabel }: {
  examMarked: (e: CalEvent) => boolean;
  kindOf: (e: CalEvent) => ReturnType<typeof eventKind>;
  lessonsFor: (day: Date) => CalEvent[];
  lessonColor: (lesson: CalEvent) => string;
  lessonLabel: (lesson: CalEvent) => string;
  gradeBadge: (e: CalEvent) => JSX.Element;
  weekStart: Date;
  focus: Date; today: Date; byDay: Map<string, CalEvent[]>; marksOf: (d: string) => DayMarks; fmt: Formats;
  colorOf: (e: CalEvent) => string; canCreate: boolean; onSelect: (d: Date) => void;
  onCreate: (d: Date, startMinutes?: number, allDay?: boolean) => void; onOpen: (e: CalEvent) => void; allDayLabel: string; todayLabel: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const startMs = weekStart.getTime();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(new Date(startMs), i)), [startMs]);
  const [nowMin, setNowMin] = useState(() => minutesOfDay(new Date()));
  useEffect(() => {
    const id = setInterval(() => setNowMin(minutesOfDay(new Date())), 60000);
    return () => clearInterval(id);
  }, []);
  // Start at 7:00 (or a bit before the current hour, if later)
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = Math.max(0, Math.min(7 * 60, minutesOfDay(new Date()) - 90)) / 60 * HOUR_PX;
  }, []);

  return (
    <div className="cal-week">
      <div className="cal-week-head">
        <div className="cal-week-gutter" />
        {days.map(day => {
          const key = ymd(day);
          const marks = marksOf(key);
          return (
            <button key={key} type="button" onClick={() => onSelect(day)}
              className={['cal-week-day', key === ymd(today) && 'today', day < today && 'past', (day.getDay() === 0 || day.getDay() === 6) && 'weekend', key === ymd(focus) && 'selected', marks.holiday && 'holiday', marks.school && 'school', (byDay.get(key) ?? []).some(examMarked) && 'exam-day'].filter(Boolean).join(' ')}>
              <span className="cal-week-wd">{fmt.weekdayShort.format(day).replace('.', '')}</span>
              <span className="cal-week-num">{day.getDate()}</span>
              {key === ymd(today) && <span className="cal-today-tag">{todayLabel}</span>}
            </button>
          );
        })}
      </div>
      <div className="cal-week-allday">
        <div className="cal-week-gutter">{allDayLabel}</div>
        {days.map(day => {
          const key = ymd(day);
          const marks = marksOf(key);
          const allDay = (byDay.get(key) ?? []).filter(e => e.allDay);
          return (
            <div key={key} className={['cal-week-allday-cell', marks.school && 'school', marks.holiday && 'holiday', (byDay.get(key) ?? []).some(examMarked) && 'exam-day'].filter(Boolean).join(' ')} onDoubleClick={() => canCreate && onCreate(day, undefined, true)}>
              {marks.holiday && <span className="cal-mark cal-mark-holiday">{marks.holiday}</span>}
              {marks.special?.map(item => <span key={item.name} className="cal-mark cal-mark-special" title={item.name}><SpecialIcon item={item} size={12} /> {item.name}</span>)}
              {marks.school && (marks.school.start === key || day.getDay() === 1 || day === days[0]) && <span className="cal-mark cal-mark-school">{marks.school.name}</span>}
              {allDay.map(e => (
                <button type="button" key={`${e.calendar}|${e.uid}|${e.recurrenceId}`} className={`cal-chip all-day${examMarked(e) ? ' exam' : ''}`} style={{ ['--event-color' as string]: colorOf(e) }} onClick={() => onOpen(e)}>
                  <EventIcon kind={kindOf(e)} size={12} />
                  <span className="cal-chip-title">{e.summary}</span>{gradeBadge(e)}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <div className="cal-week-scroll" ref={scroller}>
        <div className="cal-week-grid" style={{ height: 24 * HOUR_PX }}>
          <div className="cal-week-gutter">
            {Array.from({ length: 24 }, (_, h) => <span key={h} className="cal-hour-label" style={{ top: h * HOUR_PX }}>{h ? `${h}:00` : ''}</span>)}
          </div>
          {days.map(day => {
            const key = ymd(day);
            const timed = (byDay.get(key) ?? []).filter(e => !e.allDay);
            return (
              <div key={key} className={`cal-week-col${key === ymd(today) ? ' today' : ''}${day < today ? ' past' : ''}${day.getDay() === 0 || day.getDay() === 6 ? ' weekend' : ''}`}
                onClick={e => {
                  if (!canCreate || e.target !== e.currentTarget) return;
                  const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                  onSelect(day);
                  onCreate(day, Math.min(23 * 60 + 30, Math.floor(y / HOUR_PX * 2) * 30));
                }}>
                {/* Timetable behind the appointments; lessons overlapping an appointment of the same person are already left out */}
                {lessonsFor(day).map(l => {
                  const from = dayMinutes(l.start, day), to = dayMinutes(l.end, day);
                  return (
                    <button type="button" key={`lesson|${l.uid}|${l.start.getTime()}`} className="cal-week-lesson"
                      style={{ top: from / 60 * HOUR_PX, height: Math.max(18, (to - from) / 60 * HOUR_PX - 2), ['--event-color' as string]: lessonColor(l) }}
                      onClick={() => onOpen(l)} title={`${hhmm(minutesOfDay(l.start))}–${hhmm(minutesOfDay(l.end))} ${lessonLabel(l)}`}>
                      <span className="cal-week-lesson-title">{lessonLabel(l)}</span>
                      {to - from >= 60 && <span className="cal-week-lesson-notes">{readMeta(l.description).notes}</span>}
                    </button>
                  );
                })}
                {layoutDay(timed).map(({ event: e, lane, lanes }) => {
                  // Clip events that start the day before or end the next day
                  const from = dayMinutes(e.start, day), to = dayMinutes(e.end, day);
                  return (
                    <button type="button" key={`${e.calendar}|${e.uid}|${e.recurrenceId}|${e.start.getTime()}`} className={`cal-week-event${examMarked(e) ? ' exam' : ''}`}
                      style={{ top: from / 60 * HOUR_PX, height: Math.max(22, (to - from) / 60 * HOUR_PX - 2), left: `calc(${lane / lanes * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)`, ['--event-color' as string]: colorOf(e) }}
                      onClick={() => onOpen(e)}>
                      <span className="cal-week-event-time">{hhmm(minutesOfDay(e.start))}</span>
                      <span className="cal-week-event-title"><EventIcon kind={kindOf(e)} size={12} /> {e.summary} {gradeBadge(e)}</span>
                      {e.location && to - from >= 60 && <span className="cal-week-event-loc">{e.location}</span>}
                    </button>
                  );
                })}
                {key === ymd(today) && <div className="cal-now" style={{ top: nowMin / 60 * HOUR_PX }} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Phone month grid: same breakpoint as the CSS that turns event chips into colour bars. */
const COMPACT_MONTH_QUERY = '(max-width: 600px)';
const COMPACT_MONTH_BARS = 6;

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const list = window.matchMedia?.(query);
    if (!list) return;
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/**
 * Measure the space left after date/holiday labels, keeping overflow reachable. On phones
 * the events are thin colour bars (a tap on the cell selects the day and the day list
 * below shows them), so up to six fit without measuring.
 */
function MonthDayEvents({ children, count, moreLabel, onMore, compact = false }: { children: ReactNode[]; count: number; moreLabel: (n: number) => string; onMore: () => void; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [capacity, setCapacity] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element || compact) return;
    const observer = new ResizeObserver(() => {
      const height = element.clientHeight;
      const allFit = count * 25 <= height;
      setCapacity(Math.max(0, Math.floor((height - (allFit ? 0 : 28)) / 25)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [count, compact]);
  if (compact) {
    return <div className="cal-day-events compact" ref={ref} aria-hidden="true">
      {children.slice(0, COMPACT_MONTH_BARS)}
      {count > COMPACT_MONTH_BARS && <span className="cal-more-count">+{count - COMPACT_MONTH_BARS}</span>}
    </div>;
  }
  return <div className="cal-day-events" ref={ref}>
    {children.slice(0, capacity)}
    {count > capacity && <button type="button" className="cal-more" onDoubleClick={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onMore(); }}>{moreLabel(count - capacity)}</button>}
  </div>;
}

function DayDialog({ children, label, closeLabel, onClose }: { children: ReactNode; label: string; closeLabel: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);
  return <dialog ref={ref} className="cal-day-dialog" aria-label={label} onCancel={e => { e.preventDefault(); onClose(); }}>
    <div className="cal-day-dialog-head"><span>{label}</span><button type="button" className="cal-icon-btn" aria-label={closeLabel} onClick={onClose}><X size={20} /></button></div>
    {children}
  </dialog>;
}
