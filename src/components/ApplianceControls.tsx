import { useEffect, useRef, useState } from 'react';
import type { ApplianceConfig, HAState } from '../types';
import { getActiveHAConnection } from '../services/haWebSocket';
import { registryList } from '../services/haRegistry';
import { applianceControlOffline, countProgramStarts, mergeProgramStarts, programLabel, programOptions, programStartsFromHistory, rankPrograms, readProgramUsage, recordProgramStart, resolveApplianceControls, type ApplianceRegistryEntry } from '../services/applianceControls';
import { applianceRunning } from '../babylon/ApplianceAnimation';
import { fetchHistory } from '../services/haHistoryApi';
import { useEntityStatesVersion, watchEntityStates } from '../services/entityStateSignal';
import { useTranslation } from '../contexts/LanguageContext';

export default function ApplianceControls({ appliance, entityId, states, connected, running }: {
  appliance: ApplianceConfig; entityId: string; states: Record<string, HAState>; connected: boolean; running: boolean;
}) {
  const t = useTranslation();
  const [registry, setRegistry] = useState<ApplianceRegistryEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(true);
  const [feedback, setFeedback] = useState('');
  const [pendingProgram, setPendingProgram] = useState('');
  const controls = resolveApplianceControls(appliance, entityId, registry);
  const ids = Object.values(controls).filter((id): id is string => !!id);
  const key = JSON.stringify(ids);
  useEntityStatesVersion(ids);
  useEffect(() => watchEntityStates(JSON.parse(key)), [key]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let cancelled = false;
    setRegistry([]);
    const connection = getActiveHAConnection();
    if (connected && connection) void registryList<ApplianceRegistryEntry>(connection, 'entity').then(entries => {
      if (!cancelled) setRegistry(entries);
    }).catch(() => { if (!cancelled) setFeedback(t('popup.appliance.autoAssignFailed')); });
    return () => { cancelled = true; };
  }, [connected, entityId]);
  const [usage, setUsage] = useState<Record<string, number> | null>(null);
  const program = states[controls.program ?? ''];
  // Starts at the machine count too: derived from the recorder, browser starts as fallback.
  useEffect(() => {
    let cancelled = false;
    const programId = controls.program;
    if (!connected || !programId || !entityId) return;
    const unit = states[entityId]?.attributes.unit_of_measurement;
    const isRunning = (state: string) => applianceRunning(appliance, { entity_id: entityId, state, attributes: unit ? { unit_of_measurement: unit } : {}, last_changed: '' });
    void Promise.all([fetchHistory(programId, '30d'), fetchHistory(entityId, '30d')]).then(([programs, runs]) => {
      if (!cancelled) setUsage(countProgramStarts(mergeProgramStarts(programId, programStartsFromHistory(programs, runs, isRunning))));
    }).catch(() => { /* Ranking falls back to starts from this browser. */ });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, controls.program, entityId, running]);
  const fromHistory = !!usage && Object.keys(usage).length > 0;
  const counts = fromHistory ? usage! : readProgramUsage(controls.program ?? entityId);
  const options = rankPrograms(programOptions(program), counts);
  const presets = options.filter(option => (counts[option] ?? 0) > 0).slice(0, 4);
  const offline = applianceControlOffline(controls, states, connected);
  // Buttons report "unknown" until first use; this is not unavailability.
  const available = (id?: string) => !!id && !!states[id] && states[id].state !== 'unavailable';
  useEffect(() => {
    if (!pendingProgram) return;
    if (program?.state === pendingProgram) { setPendingProgram(''); return; }
    const timer = window.setTimeout(() => { setPendingProgram(''); setFeedback(t('popup.appliance.notConfirmed')); }, 15000);
    return () => clearTimeout(timer);
  }, [pendingProgram, program?.state]);

  async function command(kind: 'program' | 'start' | 'stop', option?: string) {
    const target = controls[kind];
    const connection = getActiveHAConnection();
    if (lock.current || offline || !target || !connection?.isConnected || !available(target)) return;
    if (kind === 'program' && (!option || !options.includes(option) || running)) return;
    if (kind === 'start' && (running || pendingProgram)) return;
    lock.current = true; setBusy(true); setFeedback('');
    if (kind === 'program') setPendingProgram(option!);
    try {
      await connection.callService(kind === 'program' ? 'select' : 'button', kind === 'program' ? 'select_option' : 'press', target, kind === 'program' ? { option } : undefined);
      if (kind === 'start' && controls.program && options.includes(program?.state ?? '')) recordProgramStart(controls.program, program!.state);
      if (mounted.current) setFeedback(t(`popup.appliance.sent.${kind}`));
    } catch {
      if (mounted.current) { setPendingProgram(''); setFeedback(t('popup.appliance.failed')); }
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  return <div className="appliance-controls">
    <label>{t('popup.appliance.program')}<select aria-label={t('popup.appliance.selectProgram')} value={pendingProgram || (options.includes(program?.state ?? '') ? program!.state : '')}
      disabled={busy || !!pendingProgram || offline || running || !available(controls.program) || !options.length}
      onChange={event => void command('program', event.target.value)}>
      <option value="" disabled>{options.length ? t('popup.chooseProgram') : t('popup.appliance.noPrograms')}</option>
      {options.map(option => <option key={option} value={option}>{programLabel(option, t)}{counts[option] > 0 ? ` (${counts[option]}×)` : ''}</option>)}
    </select></label>
    {presets.length > 0 && <div className="appliance-presets" role="group" aria-label={t('popup.appliance.frequent')}>
      {presets.map(option => <button key={option} aria-pressed={(pendingProgram || program?.state) === option} title={option}
        disabled={busy || !!pendingProgram || offline || running || !available(controls.program)}
        onClick={() => void command('program', option)}>{programLabel(option, t)}</button>)}
    </div>}
    <p className="appliance-control-hint">{fromHistory ? t('popup.appliance.sortedByHistory') : t('popup.appliance.sortedByBrowser')}</p>
    <div className="appliance-control-actions">
      <button disabled={busy || !!pendingProgram || offline || running || !available(controls.start)} onClick={() => void command('start')}>{t('popup.appliance.start')}</button>
      <button disabled={busy || offline || !available(controls.stop)} onClick={() => void command('stop')}>{t('popup.appliance.stopReset')}</button>
    </div>
    {offline && <p role="status">{t('popup.appliance.offline')}</p>}
    {controls.remote && <p className="appliance-control-hint">{t('popup.appliance.remote', { state: states[controls.remote]?.state ?? t('popup.appliance.unknown') })}</p>}
    {(!controls.program || !controls.start || !controls.stop) && <p className="appliance-control-hint">{t('popup.appliance.controlsMissing')}</p>}
    {feedback && <p role="status">{feedback}</p>}
  </div>;
}
