import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { LanguageProvider } from '../src/contexts/LanguageContext';
import MobileHome from '../src/components/Mobile/MobileHome';
import ShoppingPage from '../src/components/Shopping/ShoppingPage';
import CommandNotice from '../src/components/CommandNotice';
import { HAConnection, getActiveHAConnection, runCommand, setActiveHAConnection, type HAConnectionStatus } from '../src/services/haWebSocket';
import { mayReload } from '../src/services/reloadGuard';
import { getSetting } from '../src/services/settingsStore';

/** The phone pages on a synthetic Home Assistant: a WebSocket inside the page, steered by the test. */
interface Message { id: number; type: string; service?: string; service_data?: { item: string; status: string } }
type Item = { uid: string; summary: string; status: string };
const LIST = 'todo.groceries';

export const ha = {
  online: true, accepts: true, listFails: false, announces: true, polled: false, holdUpdates: false, refusesItems: false,
  items: [{ uid: 'a', summary: 'Milch', status: 'needs_action' }, { uid: 'b', summary: 'Brot', status: 'needs_action' }] as Item[],
  states: [
    { entity_id: LIST, state: '2', attributes: { friendly_name: 'Test', supported_features: 7 } },
    { entity_id: 'calendar.test', state: 'off', attributes: { friendly_name: 'Test', supported_features: 7 } },
    { entity_id: 'binary_sensor.example', state: 'off', attributes: { friendly_name: 'Wassermelder', device_class: 'moisture' }, last_changed: new Date().toISOString() },
  ] as { entity_id: string; state: string; attributes: Record<string, unknown>; last_changed?: string }[],
  events: [] as Record<string, unknown>[],
  log: [] as string[],
};
const sockets = new Set<FakeSocket>();
/** How many sockets the page opened in all. */
export let opened = 0;
let held: (() => void)[] = [];

class FakeSocket {
  static readonly OPEN = 1; static readonly CLOSING = 2; static readonly CLOSED = 3;
  readyState = 0;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onopen: (() => void) | null = null;
  lists: number[] = [];
  constructor() {
    opened++;
    setTimeout(() => {
      if (!ha.online) { this.onerror?.(); this.drop(); return; }
      this.readyState = 1; sockets.add(this); this.answer({ type: 'auth_required' });
    }, 20);
  }
  answer(message: object) { setTimeout(() => { if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(message) }); }, 5); }
  drop() { if (this.readyState === 3) return; this.readyState = 3; sockets.delete(this); this.onclose?.(); }
  close() { this.readyState = 3; sockets.delete(this); }
  push(id: number) { this.answer({ type: 'event', id, event: { items: ha.items } }); }
  send(text: string) {
    const message = JSON.parse(text) as Message;
    if (message.type === 'auth') { this.answer(ha.accepts ? { type: 'auth_ok' } : { type: 'auth_invalid' }); return; }
    if (message.type === 'ping') { this.answer({ type: 'pong', id: message.id }); return; }
    ha.log.push(message.service ?? message.type);
    const reply = (result: unknown, success = true) => this.answer({ id: message.id, type: 'result', success, result });
    switch (message.service ?? message.type) {
      case 'subscribe_entities': reply(null); this.answer({ type: 'event', id: message.id, event: { a: Object.fromEntries(ha.states.map(entry => [entry.entity_id, { s: entry.state, a: entry.attributes, lc: Date.parse(entry.last_changed ?? '') / 1000 }])) } }); return;
      case 'get_states': reply(ha.states); return;
      case 'get_items':
        // Lists that Home Assistant polls are refreshed after every service call; older versions then push them unchanged.
        if (ha.polled) announce();
        reply(ha.listFails ? undefined : { response: { [LIST]: { items: ha.items } } }, !ha.listFails); return;
      case 'todo/item/subscribe':
        reply(null, ha.announces);
        if (ha.announces) { this.lists.push(message.id); this.push(message.id); }
        return;
      case 'calendar/event/subscribe': reply(null); this.answer({ type: 'event', id: message.id, event: { events: ha.events } }); return;
      case 'update_item': {
        const { item, status } = message.service_data!;
        const settle = () => { ha.items = ha.items.map(entry => entry.uid === item ? { ...entry, status } : entry); reply(null); announce(); };
        if (ha.holdUpdates) held.push(settle); else settle();
        return;
      }
      case 'add_item': {
        const { item } = message.service_data!;
        const settle = () => {
          if (ha.refusesItems) { reply(undefined, false); return; }
          ha.items = [...ha.items, { uid: item, summary: item, status: 'needs_action' }]; reply(null); announce();
        };
        if (ha.holdUpdates) held.push(settle); else settle();
        return;
      }
      default: reply([]);
    }
  }
}
Object.assign(window, { WebSocket: FakeSocket });

/** Home Assistant tells every subscriber about the list. */
export function announce() { if (ha.announces) for (const socket of sockets) for (const id of socket.lists) socket.push(id); }
export function settleUpdates() { const waiting = held; held = []; waiting.forEach(settle => settle()); }
export function drop() { for (const socket of [...sockets]) socket.drop(); }
export const count = (type: string) => ha.log.filter(entry => entry === type).length;
export const reloadAllowed = () => mayReload(60_000, '#/mobile/calendar', null);

/** Stands for the 3D board: owns the active connection and opens the list above itself. */
function Board() {
  const [status, setStatus] = useState<HAConnectionStatus>('disconnected');
  const [seen, setSeen] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const connection = new HAConnection(getSetting('connection').haSettings, { onStatusChanged: next => { setStatus(next); if (next === 'connected') setSeen(true); } });
    setActiveHAConnection(connection); connection.connect();
    return () => { setActiveHAConnection(null); connection.dispose(); };
  }, []);
  return <>
    <CommandNotice connectionLost={seen && status !== 'connected'} authError={status === 'auth_error'} />
    <button id="open-list" onClick={() => setOpen(true)}>{status}</button>
    <button id="behind">Dahinter</button>
    {open && <ShoppingPage onClose={() => setOpen(false)} />}
  </>;
}
export const boardConnected = () => !!getActiveHAConnection()?.isConnected;
export const failCommand = () => runCommand(getActiveHAConnection(), 'light', 'turn_on', 'light.example_lamp').then(() => 'sent', () => 'failed');

export function mount(path: string) {
  document.body.innerHTML = '<div id="root"></div>';
  createRoot(document.getElementById('root')!).render(<LanguageProvider><MemoryRouter initialEntries={[path]}>
    <Routes><Route path="/mobile/*" element={<MobileHome />} /><Route path="/shopping" element={<ShoppingPage />} /><Route path="/" element={<Board />} /></Routes>
  </MemoryRouter></LanguageProvider>);
}
