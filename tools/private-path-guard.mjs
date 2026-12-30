// The Vite dev server is open to the LAN, but the folders below hold private data:
// models and screenshots of the apartment, chat settings, installation values.
// `server.fs.deny` would also block the import and QA pages opened on this PC.
const PRIVATE_FOLDERS = new Set(['.qa', '.claude', '.private', '.git']);

/** Vite middleware: other devices get 403 for private folders, also below /@fs/. */
export function privatePathGuard(req, res, next) {
  const { remoteAddress: from = '', localAddress } = req.socket;
  // The second case is this PC using its own LAN address.
  if (/^(?:::1$|(?:::ffff:)?127\.)/.test(from) || from === localAddress) return next();
  const refuse = status => { res.statusCode = status; res.end(); };
  let pathname;
  try { pathname = decodeURIComponent((req.url ?? '').split(/[?#]/)[0]); } catch { return refuse(400); }
  // Windows accepts \ as well, ignores the case and dots or spaces at the end of a name.
  const names = pathname.split(/[\\/]/).map(name => name.replace(/[. ]+$/, '').toLowerCase());
  return names.some(name => PRIVATE_FOLDERS.has(name)) ? refuse(403) : next();
}
