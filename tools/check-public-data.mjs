import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Domains that are mostly code words (scene, group, event, image, text, zone) are left out on purpose.
const entityPattern = /\b(?:alarm_control_panel|automation|binary_sensor|button|calendar|camera|climate|cover|device_tracker|fan|input_(?:boolean|button|datetime|number|select|text)|light|lock|media_player|notify|number|person|select|sensor|siren|switch|todo|vacuum)\.[a-z][a-z0-9_]*/g;
export const entitiesIn = text => [...new Set(text.match(entityPattern) ?? [])];
const privateIp = /\b(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})\b/;
const secret = /(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+\.|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/;
const macAddress = /(?<![\da-f:-])[\da-f]{2}([:-])(?:[\da-f]{2}\1){4}[\da-f]{2}(?![\da-f:-])/i;
// 4 decimals are about 10 m. Fewer (a town) and 0 (the public default) are fine.
const exactPosition = /(?:latitude|longitude|(?<![a-z])(?:lat|lon|lng)(?![a-z]))[\w"'\]]*\s*[:=]\s*["'(]*-?(?!0+\.0+\b)\d{1,3}\.\d{4,}/i;
const mailAddress = /([a-z0-9._%+-]+)@((?:[a-z0-9-]+\.)+[a-z]{2,})\b/gi;
const privateMail = 'mail address (use example.com)';
// Blender scripts multiply with matrix_world@..., which only looks like an address.
const publicMail = (name, domain) => /^noreply$|matrix_world$/i.test(name) || /(?:^|\.)(?:github\.com|example(?:\.[a-z]+)?|invalid|test)$/i.test(domain);
export function inspectText(text, policy, denied = []) {
  const issues = [];
  if (privateIp.test(text)) issues.push('private IPv4 address');
  if (/\b(?:fd|fc)[a-f\d]{2}:(?:[a-f\d:]+:)[a-f\d]+\b/i.test(text)) issues.push('private IPv6 address');
  if (/[A-Za-z]:[\\/](?:Users|projects)[\\/](?!<)/i.test(text)) issues.push('absolute workstation path');
  if (secret.test(text)) issues.push('credential or private key');
  if (macAddress.test(text)) issues.push('MAC address');
  if (exactPosition.test(text)) issues.push('exact coordinates (at most 3 decimals)');
  if ([...text.matchAll(mailAddress)].some(([, name, domain]) => !publicMail(name, domain))) issues.push(privateMail);
  if (denied.some(value => value && text.toLowerCase().includes(value.toLowerCase()))) issues.push('private local denylist match');
  if (entitiesIn(text).some(id => !policy.entities.includes(id))) issues.push('unreviewed entity identifier (review public-data-policy.json)');
  return issues;
}
const git = (...args) => execFileSync('git', args, { maxBuffer: 32 * 1024 * 1024 });
const textExtensions = /\.(?:ts|tsx|js|mjs|py|ps1|md|json|yaml|yml|html|css|conf|txt|svg|sh)$|(?:^|\/)(?:LICENSE|NOTICE|Dockerfile|\.gitignore|\.gitattributes)$/;
/**
 * The private terms, from this folder or from the main checkout: a linked worktree
 * has no .private folder of its own. Null when there is no list or it is empty.
 */
export function loadDenylist(folder = '.') {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: folder, encoding: 'utf8' }).trim();
  const file = [folder, path.dirname(common)].map(dir => path.join(dir, '.private', 'public-denylist.json')).find(name => fs.existsSync(name));
  if (!file) return null;
  let terms;
  // The parser quotes the text it cannot read, which must not reach a log.
  try { terms = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw Error('.private/public-denylist.json is not valid JSON.'); }
  if (!Array.isArray(terms)) throw Error('.private/public-denylist.json must be a JSON list of texts.');
  terms = terms.filter(term => typeof term === 'string' && term.trim());
  return terms.length ? terms : null;
}
/** Interface texts have keys such as calendar.today, which look like calendar entities. */
const textKeys = json => entitiesIn([...json.matchAll(/"(calendar\.[^"]+)"\s*:/g)].map(match => match[1]).join('\n'));
export function checkRef(ref, policy, denied = []) {
  const entries = git('ls-tree','-r','-z',ref).toString().split('\0').filter(Boolean).map(line => {
    const tab=line.indexOf('\t'); return {path:line.slice(tab+1),sha:line.slice(0,tab).split(' ')[2]};
  });
  const packed = execFileSync('git',['cat-file','--batch'],{input:entries.map(e=>e.sha).join('\n')+'\n',maxBuffer:64*1024*1024});
  const blobs=new Map();let offset=0;
  for(const entry of entries){const end=packed.indexOf(10,offset),size=Number(packed.subarray(offset,end).toString().split(' ')[2]);if(!Number.isFinite(size))throw Error('Unable to read Git object');blobs.set(entry.path,packed.subarray(end+1,end+1+size));offset=end+size+2;}
  const failures = [];
  const texts = blobs.get('src/i18n/translations.json');
  if (texts) policy = { ...policy, entities: [...policy.entities, ...textKeys(texts.toString('utf8'))] };
  const type = git('cat-file','-t',ref).toString().trim();
  if (type==='tag') {
    const issues=inspectText(git('cat-file','tag',ref).toString(),policy,denied);
    if(issues.length) failures.push('tag message: '+issues.join(', '));
  }
  if(type==='commit') {
    const metadata=git('show','-s','--format=%B%n%an%n%ae%n%cn%n%ce',ref).toString();
    const issues=inspectText(metadata,policy,denied);
    if(issues.length) failures.push('commit metadata: '+issues.join(', '));
  }
  for (const {path} of entries) {
    const issues = [];
    if (/(^|\/)(?:\.private|\.qa|\.venv|__pycache__|node_modules|dist)(\/|$)|(^|\/)\.env(?:\..*)?\.local$/.test(path)) issues.push('local-only path');
    if (denied.some(value => path.toLowerCase().includes(value.toLowerCase()))) issues.push('private filename');
    const bytes = blobs.get(path);
    if (textExtensions.test(path) || path.startsWith('.github/')) {
      // npm copies the deprecation notes of public packages into the lock file; some name a contact address.
      issues.push(...inspectText(bytes.toString('utf8'),policy,denied).filter(issue => issue!==privateMail || path!=='package-lock.json'));
      if(path==='src/constants/location.ts' && !/latitude:\s*0\s*,\s*longitude:\s*0\s*,/.test(bytes.toString())) issues.push('location default must be anonymous (0, 0)');
    } else if (policy.binarySha256[path] !== createHash('sha256').update(bytes).digest('hex')) issues.push('new or changed binary requires visual/privacy review');
    if (issues.length) failures.push(`${path}: ${[...new Set(issues)].join(', ')}`);
  }
  return failures;
}
function main() {
  const policy = JSON.parse(fs.readFileSync('public-data-policy.json','utf8'));
  const denied = loadDenylist();
  let refs = [];
  if(process.argv.includes('--pre-push')) {
    if(!denied) throw Error('The private denylist is missing or empty, so names, addresses and host names would not be checked. Create .private/public-denylist.json in the main checkout: a JSON list of the private terms, for example ["Name", "Street", "hostname"]. The file is ignored by Git.');
    const remote = process.argv[process.argv.indexOf('--pre-push')+1];
    if(remote!=='origin') throw Error('Publishing is configured for origin only. Review the target before pushing.');
    for(const line of fs.readFileSync(0,'utf8').trim().split('\n').filter(Boolean)) {
      const [,local,,remoteSha]=line.split(/\s+/);
      if(/^0+$/.test(local)) continue;
      const args = /^0+$/.test(remoteSha) ? [local,'--not','--remotes=origin'] : [`${remoteSha}..${local}`];
      refs.push(...git('rev-list',...args).toString().trim().split('\n').filter(Boolean),local);
    }
  } else refs=[process.argv[2] ?? 'HEAD'];
  const failures=[];
  for(const ref of new Set(refs)) failures.push(...checkRef(ref,policy,denied ?? []).map(f=>`${ref.slice(0,12)} ${f}`));
  if(failures.length) {console.error(failures.join('\n'));console.error('Publication blocked. Anonymize the data; do not bypass the hook or auto-approve the allowlist.');process.exitCode=1;}
  else console.log(`Public-data check passed (${new Set(refs).size} Git tree(s), ${denied ? `${denied.length} private terms` : 'private terms NOT checked'}).`);
  if(!denied) console.log('Notice: no .private/public-denylist.json here (normal in CI). Names, addresses and host names were not checked.');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try { main(); } catch(error) { console.error(error.message); console.error('Publication blocked.'); process.exitCode=1; }
}
