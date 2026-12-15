import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coverSupports,sleepButtonMode} from '../src/services/coverControls.ts';

const state=(value,features=15)=>({state:value,attributes:{supported_features:features}});

test('the sleep button stops all shutters while any of them moves',()=>{
 assert.equal(sleepButtonMode([state('closed'),state('closed')]),'wake');
 assert.equal(sleepButtonMode([state('closed'),state('open')]),'sleep');
 for(const moving of ['opening','closing']){
  assert.equal(sleepButtonMode([state('closed'),state(moving)]),'stop');
  assert.equal(sleepButtonMode([state('open'),state(moving),state('unavailable')]),'stop');
 }
 // Unavailable shutters neither block nor trigger the stop mode.
 assert.equal(sleepButtonMode([state('open'),state('unavailable'),undefined]),'sleep');
});

test('stop is only sent to shutters that support it',()=>{
 // Open and close only (features 1 + 2): such a shutter is skipped by the stop all action.
 assert.equal(coverSupports(state('closing',3),'stop_cover'),false);
 assert.equal(coverSupports(state('closing'),'stop_cover'),true);
});
