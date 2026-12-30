import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commandErrorText } from '../src/services/commandError.ts';
import { CommandError, HAConnection, runCommand, COMMAND_FAILED_EVENT } from '../src/services/haWebSocket.ts';

const t = (key, params) => params ? `${key} ${params.message}` : key;
const text = error => {
  const { warn } = console, logged = [];
  console.warn = (...args) => logged.push(args.at(-1));
  try { return commandErrorText(error, t); } finally { console.warn = warn; assert.deepEqual(logged, [error], 'the original stays in the log'); }
};

globalThis.window = Object.assign(new EventTarget(), { location: { protocol: 'http:' } });
class Socket {
  static OPEN = 1;
  readyState = 1;
  constructor() { Socket.last = this; }
  receive(message) { this.onmessage({ data: JSON.stringify(message) }); }
  send(data) { this.sent = JSON.parse(data); }
  close() { this.readyState = 3; }
}
globalThis.WebSocket = Socket;
function connect() {
  const connection = new HAConnection({ url: 'ha.invalid', port: 8123, token: 'test-only' }, {});
  connection.connect();
  Socket.last.receive({ type: 'auth_required' });
  Socket.last.receive({ type: 'auth_ok' });
  return connection;
}
const press = connection => connection.callService('button', 'press', 'button.sleep');
/** What the request rejected with. */
const failure = promise => promise.then(() => assert.fail('must reject'), error => error);

test('every way a request can fail on the socket has a readable text', async context => {
  context.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const connection = connect();
  try {
    const refused = failure(press(connection));
    Socket.last.receive({ id: Socket.last.sent.id, type: 'result', success: false, error: { code: 'x', message: 'Water tank is empty' } });
    assert.equal(text(await refused), 'command.rejected Water tank is empty');

    const unanswered = failure(press(connection));
    context.mock.timers.tick(15_000);
    assert.equal((await unanswered).message, 'Timeout');
    assert.equal(text(await unanswered), 'command.timeout');

    const replaced = failure(press(connection));
    connection.forceReconnect();
    assert.equal((await replaced).message, 'Reconnecting');
    assert.equal(text(await replaced), 'command.interrupted');

    const early = await failure(press(connection));
    assert.equal(early.message, 'Connection is not open');
    assert.equal(text(early), 'command.interrupted');

    Socket.last.receive({ type: 'auth_ok' });
    const dropped = failure(press(connection));
    Socket.last.onclose();
    assert.equal((await dropped).message, 'Connection closed');
    assert.equal(text(await dropped), 'command.interrupted');
  } finally { connection.dispose(); }
  const other = connect(), pending = failure(press(other));
  other.dispose();
  assert.equal(text(await pending), 'command.interrupted');
});

test('texts written by the app stay as they are', () => {
  assert.equal(text(new Error('An der Sync-Box ist eine andere oder keine Sync-Zone ausgewählt.')), 'An der Sync-Box ist eine andere oder keine Sync-Zone ausgewählt.');
  assert.equal(text(new Error('')), 'command.failed');
  assert.equal(text('odd'), 'command.failed');
  assert.equal(text(undefined), 'command.failed');
  assert.equal(text(new CommandError('failed', '[object Object]')), 'command.failed');
});

test('the notice on the board still hears only of offline and failed', async () => {
  const reasons = [], listener = event => reasons.push(event.detail.reason), { warn } = console;
  window.addEventListener(COMMAND_FAILED_EVENT, listener);
  console.warn = () => {};
  try {
    const conn = { isConnected: true, callService: async () => { throw new CommandError('timeout', 'Timeout'); } };
    const error = await failure(runCommand(conn, 'button', 'press', 'button.sleep'));
    assert.equal(error.reason, 'timeout', 'the caller gets the cause');
    assert.equal((await failure(runCommand(null, 'button', 'press', 'button.sleep'))).reason, 'offline');
    assert.deepEqual(reasons, ['failed', 'offline']);
  } finally { console.warn = warn; window.removeEventListener(COMMAND_FAILED_EVENT, listener); }
});
