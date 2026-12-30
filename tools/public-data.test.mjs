import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkRef, inspectText, loadDenylist } from './check-public-data.mjs';
const policy={entities:['switch.desktop_main_power']};
test('publication rejects local network addresses and private installation paths',()=>{
  const ip=[192,168,2,45].join('.');
  assert.ok(inspectText(ip,policy).length);
  assert.ok(inspectText('D:'+String.fromCharCode(92)+'Users'+String.fromCharCode(92)+'private',policy).length);
  assert.deepEqual(inspectText('http://homeassistant.local:8123',policy),[]);
});
test('publication detects local names and unreviewed entity identifiers',()=>{
  assert.ok(inspectText('PrivateDevice',policy,['PrivateDevice']).length);
  assert.ok(inspectText('switch.'+'unreviewed_device',policy).length);
  assert.deepEqual(inspectText('switch.desktop_main_power',policy),[]);
});
// The invented values below are put together at run time: this file is checked, too.
test('publication detects people, calendars and other personal entity types',()=>{
  for(const domain of ['person','device_tracker','calendar','todo','notify','climate','vacuum','input_boolean','alarm_control_panel','siren'])
    assert.ok(inspectText(domain+'.'+'somebody_private',policy).length,domain);
  // Mostly code words, left out on purpose.
  assert.deepEqual(inspectText('scene.'+'dispose event.'+'target group.'+'name',policy),[]);
});
test('publication detects MAC addresses, exact coordinates and mail addresses',()=>{
  const mac=['02','1a','2b','3c','4d','5e'];
  for(const text of [mac.join(':'),mac.join('-').toUpperCase()]) assert.deepEqual(inspectText(text,policy),['MAC address']);
  assert.deepEqual(inspectText([...mac,...mac].join(':'),policy),[],'part of a longer fingerprint');
  const exact='12.'+'3456789';
  for(const text of ['latitude: '+exact,'{"longitude":'+exact+'}','lat='+exact,'home_lng = -'+exact,'lon: "'+exact+'"'])
    assert.deepEqual(inspectText(text,policy),['exact coordinates (at most 3 decimals)'],text);
  for(const text of ['latitude: 0, longitude: 0','latitude: 0.0000','latitude: 52.52','flat = '+exact,'translate('+exact+', '+exact+')'])
    assert.deepEqual(inspectText(text,policy),[],text);
  const at=(name,domain)=>name+'@'+domain;
  assert.deepEqual(inspectText(at('first.last','mail-provider.net'),policy),['mail address (use example.com)']);
  assert.ok(inspectText(at('someone','not-example.com'),policy).length);
  for(const text of [at('user','example.com'),at('a','photos.example.org'),at('1+name','users.noreply.github.com'),at('noreply','anthropic.com'),at('mesh.matrix_world','v.co'),'react@18.3.1'])
    assert.deepEqual(inspectText(text,policy),[],text);
});

const tool=fileURLToPath(new URL('./check-public-data.mjs',import.meta.url));
/** A small repository of its own with a linked worktree, like the ones agents work in. */
function repository(run) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hometwin-privacy-'));
  const main=path.join(root,'main'), linked=path.join(root,'linked');
  // Inside a hook Git points these at the real repository.
  const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!name.startsWith('GIT_')));
  const git=(...args)=>execFileSync('git',['-c','user.name=Test','-c','user.email=test@example.com','-c','commit.gpgsign=false','-c','tag.gpgsign=false',...args],{cwd:main,env,encoding:'utf8'}).trim();
  const write=(name,text,folder=main)=>{const file=path.join(folder,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text);};
  const check=(folder,args,input='')=>spawnSync(process.execPath,[tool,...args],{cwd:folder,env,input,encoding:'utf8'});
  const here=process.cwd();
  try {
    fs.mkdirSync(main); git('init','--quiet','--initial-branch=main');
    write('public-data-policy.json',JSON.stringify({entities:[],binarySha256:{}}));
    write('src/i18n/translations.json',JSON.stringify({en:{'calendar.allDay':'All day'}}));
    write('src/view.ts',"t('calendar.allDay')");
    write('.gitignore','.private/'); git('add','.'); git('commit','--quiet','-m','First');
    git('worktree','add','--quiet','--detach',linked);
    run({main,linked,git,write,check,push:folder=>check(folder,['--pre-push','origin'],`refs/heads/main ${git('rev-parse','HEAD')} refs/heads/main ${'0'.repeat(40)}\n`)});
  } finally { process.chdir(here); fs.rmSync(root,{recursive:true,force:true}); }
}
test('a push without the private denylist is refused, a manual run says what it did not check',()=>{
  repository(({main,linked,write,check,push})=>{
    for(const folder of [main,linked]) {
      assert.equal(loadDenylist(folder),null);
      const refused=push(folder);
      assert.equal(refused.status,1);
      assert.match(refused.stderr,/denylist is missing or empty[\s\S]*Create \.private\/public-denylist\.json/);
    }
    const manual=check(main,[]);
    assert.equal(manual.status,0,manual.stderr);
    assert.match(manual.stdout,/private terms NOT checked[\s\S]*Notice/);
    write('.private/public-denylist.json','[]');
    assert.equal(push(main).status,1,'an empty list protects nothing');
    write('.private/public-denylist.json','["Invented Name"');
    const broken=push(main);
    assert.equal(broken.status,1);
    assert.ok(!(broken.stderr+broken.stdout).includes('Invented'),'the content of the list is never printed');
  });
});
test('a linked worktree uses the denylist of the main checkout',()=>{
  repository(({main,linked,git,write,push})=>{
    write('.private/public-denylist.json',JSON.stringify(['Invented Name','']));
    assert.deepEqual(loadDenylist(linked),['Invented Name']);
    const passed=push(linked);
    assert.equal(passed.status,0,passed.stderr);
    assert.match(passed.stdout,/1 private terms/);
    write('notes.md','Room of invented name'); git('add','.'); git('commit','--quiet','-m','Second');
    const blocked=push(linked);
    assert.equal(blocked.status,1);
    assert.match(blocked.stderr,/notes\.md: private local denylist match/);
    // A list of the worktree itself comes first.
    write('.private/public-denylist.json',JSON.stringify(['Other']),linked);
    assert.deepEqual(loadDenylist(linked),['Other']);
    assert.deepEqual(loadDenylist(main),['Invented Name']);
  });
});
test('contact addresses of npm packages in the lock file do not block a push',()=>{
  repository(({main,git,write})=>{
    process.chdir(main);
    const nothing={entities:[],binarySha256:{}}, note=JSON.stringify({deprecated:'Contact author'+'@'+'package-author.net'});
    write('package-lock.json',note); git('add','.'); git('commit','--quiet','-m','Second');
    assert.deepEqual(checkRef('HEAD',nothing),[]);
    assert.deepEqual(checkRef('HEAD',nothing,['package-author']),['package-lock.json: private local denylist match']);
    write('package.json',note); git('add','.'); git('commit','--quiet','-m','Third');
    assert.deepEqual(checkRef('HEAD',nothing),['package.json: mail address (use example.com)']);
  });
});
test('tag messages are checked and translation keys are no calendars',()=>{
  repository(({main,git,write})=>{
    process.chdir(main);
    const nothing={entities:[],binarySha256:{}};
    assert.deepEqual(checkRef('HEAD',nothing),[]);
    git('tag','-a','v1','-m','Greetings from Invented Name');
    assert.deepEqual(checkRef('v1',nothing,['Invented Name']),['tag message: private local denylist match']);
    write('src/view.ts',"fetchEvents('calendar."+"somebody')"); git('add','.'); git('commit','--quiet','-m','Second');
    assert.match(checkRef('HEAD',nothing).join(),/^src\/view\.ts: unreviewed entity/);
  });
});
