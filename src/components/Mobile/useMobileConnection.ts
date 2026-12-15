import { useEffect, useMemo, useRef, useState } from 'react';
import { HAConnection, getActiveHAConnection, setActiveHAConnection, type HAConnectionStatus } from '../../services/haWebSocket';
import { getSetting } from '../../services/settingsStore';
import { setHomeStatusRegistry } from '../../services/homeStatus';
import type { HAState } from '../../types';

/** Live state events are collected and published at most this often. */
const FLUSH_MS = 1000;

/** A lightweight owner for the start page and its calendar; never starts a 3D scene. */
export function useMobileConnection(simulation: boolean) {
  const [status, setStatus] = useState<HAConnectionStatus>('disconnected');
  // Events mutate the ref in place; `version` publishes them (throttled) to React.
  const statesRef = useRef<Record<string, HAState>>({});
  const [version, setVersion] = useState(0);
  const [ready, setReady] = useState(false);
  const connection = useRef<HAConnection | null>(null);
  const settings = getSetting('connection');
  const configured = !simulation && settings.mode === 'live' && !!settings.haSettings.url && !!settings.haSettings.token;
  useEffect(() => {
    if (!configured) return;
    let alive = true;
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    const flush = () => {
      if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
      if (alive) setVersion(n => n + 1);
    };
    const scheduleFlush = () => { if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS); };
    const conn = new HAConnection(settings.haSettings, {
      onStatusChanged: next => {
        if (!alive) return;
        setStatus(next);
        if (next !== 'connected') { setReady(false); statesRef.current = {}; flush(); }
        else void conn.request({ type: 'config/entity_registry/list' }).then(result => {
          if (alive && Array.isArray(result)) { setHomeStatusRegistry(result); flush(); }
        }).catch(() => { /* Registry access is optional for non-admin HA users. */ });
      },
      onInitialStates: list => {
        if (!alive) return;
        statesRef.current = Object.fromEntries(list.map(state => [state.entity_id, state]));
        setReady(true); flush();
      },
      onStateChanged: (id, state) => {
        if (!alive) return;
        statesRef.current[id] = state;
        scheduleFlush();
      },
    });
    connection.current = conn;
    setActiveHAConnection(conn);
    conn.connect();
    // Returning to the foreground: ping the socket and keep it when it answers.
    const resume = () => { if (!document.hidden) conn.verify(); };
    // The network itself changed: start a fresh socket.
    const online = () => conn.forceReconnect();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', online);
    return () => {
      alive = false;
      if (flushTimer) clearTimeout(flushTimer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', online);
      if (getActiveHAConnection() === conn) setActiveHAConnection(null);
      connection.current = null;
      conn.dispose();
    };
    // Settings are edited outside this route; remounting reads the new connection.
  }, [configured]);
  // A fresh object per published version, so consumers can memoise on it.
  const states = useMemo(() => ({ ...statesRef.current }), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  return { status, states, version, ready, configured, reconnect: () => connection.current?.forceReconnect() };
}
