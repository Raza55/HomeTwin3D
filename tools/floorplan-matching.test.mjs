import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { suggestFloorplanMatches as suggest } from '../src/services/floorplanMatching.ts';
import { de, en } from './translate.mjs';
const suggestFloorplanMatches = (objects, entities, rooms = [], t = de) => suggest(objects, entities, rooms, t);
// Digest of the large synthetic case, captured from the implementation before the token memo refactor.
const REFERENCE_DIGEST = 'd4372bded0588800f5b117000e2abe8e052e0a776160e76875c648a878f5eb0c';
const object = (id, label = 'Küchenspot 2', room = 'Küche') => ({ id, label, room, domain: 'light', entityId: '', position: { x: 0, y: 2, z: 0 } });
const entity = (id, name, areaName = 'Küche') => ({ entity_id: `light.${id}`, friendly_name: name, areaId: areaName, areaName });

test('TV top and back names match German fixture positions without confusing bottom', () => {
 const options=[entity('back','Hue TV back right','Wohnzimmer'),entity('top','Hue TV right top','Wohnzimmer'),entity('bottom','Hue TV right bottom','Wohnzimmer')];
 const result=suggestFloorplanMatches([object('play','Hue Play oben rechts','Wohnzimmer')],options).get('play');
 assert.equal(result[0].entity.entity_id,'light.top');
 assert.equal(result.find(p=>p.entity.entity_id==='light.bottom').automatic,false);
 const back=suggestFloorplanMatches([object('tv','TV Lightstrip Rückseite','Wohnzimmer')],options).get('tv');
 assert.equal(back[0].entity.entity_id,'light.back');
});
test('uses friendly numbering despite stale entity ID, excludes wrong domain and groups', () => {
  const result = suggestFloorplanMatches([object('a')], [entity('kuchenspot_1','Küchenspot 2'), entity('kuchenspot_2','Küchenspot 3'), { ...entity('group','Küchenspot 2'), group: true }, { ...entity('cover','Küchenspot 2'), entity_id: 'cover.kuchenspot_2' }]).get('a');
  assert.equal(result.length, 2); assert.equal(result[0].entity.entity_id, 'light.kuchenspot_1'); assert.equal(result[0].automatic, true);
});
test('ties, conflicting directions and competing fixtures never auto-match', () => {
  const entities = [entity('a','Küchenspot 2'), entity('b','Küchenspot 2')];
  assert.equal(suggestFloorplanMatches([object('a')], entities).get('a')[0].automatic, false);
  for (const proposals of suggestFloorplanMatches([object('a'),object('b')], [entities[0]]).values()) assert.equal(proposals[0].automatic, false);
  assert.equal(suggestFloorplanMatches([object('a','Küche Spot links')], [entity('a','Küche Spot rechts')]).get('a')[0].automatic,false);
});
test('confirmed room conflicts prevent auto-match, existing bindings are reserved', () => {
  const a = { ...object('a'), haAreaId: 'Bad' };
  assert.equal(suggestFloorplanMatches([a], [entity('a','Küchenspot 2')]).get('a')[0].automatic, false);
  assert.equal(suggestFloorplanMatches([object('a'),{ ...object('b'), entityId: 'light.a' }], [entity('a','Küchenspot 2')]).get('a').length, 0);
});
test('position evidence comes from containing mapped room, not arbitrary HA order', () => {
  const a = object('a', 'Wandleuchte', 'Unbekannt');
  const room = { anchor: { x:0,y:0,z:0 }, zone: { width:4,depth:4 }, haAreaIds:['Küche'] };
  const results = suggestFloorplanMatches([a], [entity('b','Wandleuchte','Bad'),entity('a','Wandleuchte')],[room]).get('a');
  assert.equal(results[0].entity.entity_id,'light.a'); assert.ok(results[0].reasons.some(r=>r.includes('Raumfläche')));
  assert.equal(results[0].automatic,true);
});
test('same device domain alone is never sufficient', () => {
  const result = suggestFloorplanMatches([object('a','Deckenpanel','Kind')], [entity('a','Schranklicht','Wohnzimmer')]).get('a');
  assert.equal(result[0].automatic,false);
});
test('the reasons follow the language, scores and order do not', () => {
  const objects = [object('a'), object('b', 'Küchenspot links 3')], entities = [entity('a', 'Küchenspot 2'), entity('b', 'Küchenspot rechts 4'), entity('c', 'Regal', 'Bad')];
  const german = suggestFloorplanMatches(objects, entities), english = suggestFloorplanMatches(objects, entities, [], en);
  const plain = result => [...result].map(([id, list]) => [id, list.map(({ reasons, ...rest }) => [rest, reasons.length])]);
  assert.deepEqual(plain(english), plain(german));
  assert.ok(german.get('a')[0].reasons.includes('Name: 100 % Übereinstimmung'));
  assert.ok(english.get('a')[0].reasons.includes('Name: 100% match'));
  const reasons = [...english.values()].flat().flatMap(p => p.reasons);
  assert.ok(reasons.includes('Conflicting direction') && reasons.includes('Different number') && reasons.includes('Area: Küche'));
});
test('large synthetic inventory keeps the reference output (token memo refactor guard)', () => {
  // Deterministic generator: any change of scores, reasons, order or automatic flags changes the digest.
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const rooms = ['Küche', 'Wohnzimmer', 'Schlafzimmer', 'Bad', 'Flur', 'Kinderzimmer'];
  const words = ['Spot', 'Decke', 'Stripe', 'Spiegel', 'Esstisch', 'Bett', 'Lampe', 'Leiste', 'Rollo', 'Play'];
  const sides = ['links', 'rechts', 'oben', 'unten', 'left', 'right', 'top', ''];
  const objects = [];
  for (let i = 0; i < 120; i++) {
    const room = pick(rooms);
    objects.push({ id: `o${i}`, label: `${room} ${pick(words)} ${pick(sides)} ${1 + Math.floor(rnd() * 4)}`.trim(), room, domain: rnd() < .85 ? 'light' : 'cover', entityId: rnd() < .2 ? `${'light'}.e${Math.floor(rnd() * 400)}` : '', position: { x: rnd() * 10 - 5, y: 2, z: rnd() * 10 - 5 }, ...(rnd() < .1 ? { haAreaId: pick(rooms) } : {}) });
  }
  const entities = [];
  for (let i = 0; i < 400; i++) {
    const area = pick(rooms);
    entities.push({ entity_id: `${rnd() < .85 ? 'light' : 'cover'}.e${i}`, friendly_name: rnd() < .9 ? `${area} ${pick(words)} ${pick(sides)} ${1 + Math.floor(rnd() * 4)}` : undefined, areaId: rnd() < .8 ? area : undefined, areaName: area, deviceName: rnd() < .5 ? `Hue ${pick(words)} ${pick(sides)}` : undefined, group: rnd() < .03, disabled: rnd() < .03 });
  }
  const zones = [{ anchor: { x: 0, y: 0, z: 0 }, zone: { width: 4, depth: 4 }, haAreaIds: ['Küche'] }, { anchor: { x: 3, y: 0, z: 3 }, zone: { width: 3, depth: 3, rotationY: 30 }, haAreaIds: ['Bad'] }];
  const result = suggestFloorplanMatches(objects, entities, zones);
  const flat = [...result.entries()].map(([id, list]) => [id, list.map(p => [p.entity.entity_id, p.score, p.automatic, p.reasons.join('|')])]);
  const digest = createHash('sha256').update(JSON.stringify(flat)).digest('hex');
  assert.equal(digest, REFERENCE_DIGEST);
});
