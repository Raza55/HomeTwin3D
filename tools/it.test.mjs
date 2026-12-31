import test from 'node:test';
import assert from 'node:assert/strict';
import {itStatus,itMetric,itCommand,itNeedsConfirmation,itPrimaryAction,validateIT,ITConfigError} from '../src/services/itState.ts';
import { de, en } from './translate.mjs';
import {applyFloorplanMappings,mergeFloorplan,validateManifest} from '../src/services/floorplanImport.ts';
import {itCameraUrl,stillProxyUrl} from '../src/services/itCamera.ts';
test('Camera proxy accepts only the assigned camera on the HA origin',()=>{
  const base='http://ha.local:8123',id='camera.desktop_main_bildschirm';
  assert.equal(itCameraUrl(`/api/camera_proxy/${id}?token=test`,id,base),`${base}/api/camera_proxy/${id}?token=test`);
  for(const path of ['https://elsewhere.test/api/camera_proxy/'+id,'/api/camera_proxy/camera.other','/api/states','javascript:alert(1)']) assert.equal(itCameraUrl(path,id,base),undefined);
  validateIT({kind:'pc',devices:[{...pc,screenshotEntityId:id}]});
  assert.throws(()=>validateIT({kind:'pc',devices:[{...pc,screenshotEntityId:'sensor.cpu'}]}));
});
const pc={id:'pc',label:'PC',kind:'pc',statusEntityId:'switch.desktop_main_power',statusMode:'power',metrics:[],actions:[]};
const state=(state,attributes={})=>({state,attributes});
const german={t:de,language:'de-DE'}, english={t:en,language:'en-GB'};
test('Still pictures use the proxy next to the page, also below a sub path',()=>{
  for(const app of ['http://board.test/','https://ha.test/hometwin/','https://ha.test/api/ingress/session/']) {
    assert.equal(stillProxyUrl('ha-camera','camera.test','?token=a',app),`${app}ha-camera/camera.test?token=a`);
    assert.equal(stillProxyUrl('ha-media','media_player.qa_tv','',new URL('./',app+'index.html#/board')),`${app}ha-media/media_player.qa_tv`);
  }
});
test('Off/unknown/disconnected PCs cannot show stale metrics as live',()=>{
  assert.equal(itStatus(pc,{'switch.desktop_main_power':state('off')},true),'off');
  assert.equal(itStatus(pc,{'switch.desktop_main_power':state('on')},false),'unknown');
  assert.equal(itStatus({...pc,statusEntityId:''},{},true),'unassigned');
  assert.equal(itMetric({entityId:'sensor.cpu'},{'sensor.cpu':state('42')},false,german),'–');
  assert.equal(itMetric({entityId:'sensor.gpu',positiveOnly:true},{'sensor.gpu':state('0')},true,german),'–');
});
test('Metrics follow the language: words, running time and decimal sign',()=>{
  const now=Date.parse('2026-10-01T12:00:00Z'), both=(metric,value)=>[german,english].map(l=>itMetric({entityId:'sensor.a',...metric},{'sensor.a':state(value)},true,l,now));
  assert.deepEqual(both({},'1234.56'),['1.234,6','1,234.6']);
  assert.deepEqual(both({},'warning'),['Warnung','Warning']);
  assert.deepEqual(both({},'good'),['Gut','Good']);
  assert.deepEqual(both({},'ok'),['OK','OK']);
  assert.deepEqual(both({},'Port 3'),['Port 3','Port 3']);
  assert.deepEqual(both({format:'uptime'},'2026-10-01T09:30:00Z'),['2 Std 30 Min','2 h 30 min']);
  assert.deepEqual(both({format:'uptime'},'2026-09-29T09:30:00Z'),['2 T 2 Std','2 d 2 h']);
});
test('An invalid assignment names its part: German for the import page, translatable for the popup',()=>{
  const error=config=>{try{validateIT(config);}catch(e){return e;}};
  const cases=[[{kind:'pc',devices:[]},'devices'],[{kind:'pc',devices:[{...pc,statusEntityId:'nonsense'}]},'device'],[{kind:'pc',devices:[{...pc,screenshotEntityId:'sensor.cpu'}]},'camera'],
    [{kind:'pc',devices:[{...pc,actions:[{id:'power',label:'Power',kind:'toggle',entityId:'script.anything'}]}]},'actions']];
  for(const [config,part] of cases){
    const e=error(config);
    assert.ok(e instanceof ITConfigError,part); assert.equal(e.part,part);
    assert.equal(e.message,de(`popup.it.invalid.${part}`)); assert.equal(String(e),`Error: ${e.message}`);
    assert.match(en(`popup.it.invalid.${part}`),/^Invalid /);
  }
});
test('Dashboard switches support explicit on AND off, never internet-access switches',()=>{
  for(const entityId of ['switch.desktop_main_power','switch.desktop_secondary_power','switch.storage_server']){
    const a={id:'power',label:'Hauptschalter',entityId,kind:'toggle'};
    assert.deepEqual(itCommand(a,pc,{[entityId]:state('off')},true),{domain:'switch',service:'turn_on',entityId});
    assert.equal(itCommand(a,pc,{[entityId]:state('on')},true).service,'turn_off');
    assert.equal(itCommand(a,pc,{[entityId]:state('unavailable')},true),null);
    assert.equal(itCommand(a,pc,{[entityId]:state('on')},false),null);
  }
});
test('Never-pressed MQTT button is usable only while PC is on',()=>{
  const a={id:'sleep',label:'Schlafen',entityId:'button.sleep',kind:'button'};
  assert.equal(itCommand(a,pc,{'switch.desktop_main_power':state('on'),'button.sleep':state('unknown')},true).service,'press');
  assert.equal(itCommand(a,pc,{'switch.desktop_main_power':state('off'),'button.sleep':state('unknown')},true),null);
});
const power={id:'power',label:'Hauptschalter',entityId:'switch.desktop_main_power',kind:'toggle'};
const sleep={id:'sleep',label:'Schlafen',entityId:'button.sleep',kind:'button'};
const wake={id:'wake',label:'Wecken',entityId:'switch.example',kind:'wake'};
test('Buttons and cutting the power ask first, switching on and waking do not',()=>{
  assert.equal(itNeedsConfirmation(sleep,{}),true);
  assert.equal(itNeedsConfirmation(power,{'switch.desktop_main_power':state('on')}),true);
  assert.equal(itNeedsConfirmation(power,{'switch.desktop_main_power':state('off')}),false);
  assert.equal(itNeedsConfirmation(power,{}),false);
  assert.equal(itNeedsConfirmation(wake,{'switch.example':state('off')}),false);
});
test('A long press never cuts the power: it runs without a question',()=>{
  const device={...pc,statusEntityId:'binary_sensor.example',actions:[power,sleep,wake]};
  const at=(status,plug,wakeState='unavailable',buttons='unknown')=>itPrimaryAction(device,{'binary_sensor.example':state(status),'switch.desktop_main_power':state(plug),'switch.example':state(wakeState),'button.sleep':state(buttons)},true)?.id??null;
  assert.equal(at('on','on'),'sleep');
  assert.equal(at('off','off'),'power');
  assert.equal(at('off','on'),null,'the PC is off but its plug is on');
  assert.equal(at('off','on','off'),'wake');
  assert.equal(at('unavailable','off'),null);
  assert.equal(at('on','on','off','unavailable'),null);
});
test('IT assignments survive a model reimport and cannot become generic sensor controls',()=>{
  const object={id:'test-it',domain:'sensor',entityId:'',label:'PC',position:{x:0,y:1,z:0},size:{width:.1,height:.1,depth:.1},rotationY:0,it:{kind:'pc',devices:[pc]}};
  const manifest=validateManifest({version:1,source:'test.blend',coordinateSystem:'babylon-lh-meters',objects:[object]});
  const config=applyFloorplanMappings({lights:[],location:{latitude:0,longitude:0}},manifest);
  config.model.floorplan.objects[0].it.devices[0].statusEntityId='switch.custom_pc';
  manifest.objects[0].it.devices[0].rgbMaterials=['new_model_leds'];
  const merged=mergeFloorplan(config,manifest);
  assert.equal(merged.model.floorplan.objects[0].it.devices[0].statusEntityId,'switch.custom_pc');
  assert.deepEqual(merged.model.floorplan.objects[0].it.devices[0].rgbMaterials,['new_model_leds']);
  assert.equal(merged.displays?.length??0,0);
  assert.throws(()=>validateIT({kind:'pc',devices:[{...pc,actions:[{id:'power',label:'Power',kind:'toggle',entityId:'script.anything'}]}]}));
});
