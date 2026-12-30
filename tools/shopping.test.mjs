import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseShoppingInput, learnPurchase, shoppingSuggestions, fetchShoppingLists, fetchShoppingItems, addShoppingItem, readItems, readPurchases, pollShopping, ShoppingChanges, removeShoppingItems, removeCompletedShoppingItems, pollDue, watchShoppingList } from '../src/services/shopping.ts';
import { detectShoppingCategory, categoryFor, shoppingProductKey, groupShoppingItems, validateCategoryOverrides } from '../src/services/shoppingCategories.ts';
import { shoppingProducts, shoppingSets, presetNames, matchesShoppingSearch } from '../src/services/shoppingPresets.ts';

test('expanded catalogue has unique bilingual products and matching categories', () => {
  assert.ok(shoppingProducts.length >= 150);
  for (const language of ['de', 'en']) {
    assert.equal(new Set(shoppingProducts.map(p => p[language])).size, shoppingProducts.length);
    for (const product of shoppingProducts) {
      assert.ok(product[language]);
      assert.equal(detectShoppingCategory(product[language]), product.category, product[language]);
    }
  }
  for (const set of shoppingSets) {
    assert.equal(presetNames(set, false).length, set.items.length);
    assert.ok(presetNames(set, false).every(Boolean));
  }
});
test('search supports umlauts, ASCII equivalents and multiple words without changing names', () => {
  for (const query of ['Käse', 'Kaese', 'kase']) assert.ok(matchesShoppingSearch('Frischkäse', query));
  assert.ok(matchesShoppingSearch('Äpfel', 'apfel'));
  assert.ok(matchesShoppingSearch('Crème fraîche', 'creme'));
  assert.ok(matchesShoppingSearch('Frozen vegetables', 'veg fro'));
  assert.equal(matchesShoppingSearch('Milch', 'Brot'), false);
  assert.deepEqual(shoppingSuggestions([], [], 'kaese', ['Frischkäse']), ['Frischkäse']);
});

test('categories recognize German and English products and avoid misleading substrings', () => {
  const examples = { '2 kg Äpfel': 'produce', 'Eisbergsalat': 'produce', 'Vollkornbrot': 'bakery', '6 Eier': 'chilled', 'Hafermilch': 'chilled', '500 g Hackfleisch': 'protein', 'Kokosmilch': 'pantry', 'Tomatenmark': 'pantry', 'TK-Spinat': 'frozen', 'Mineralwasser': 'drinks', 'Butterkekse': 'snacks', 'Milchschokolade': 'snacks', 'Spülmittel': 'household', 'Katzenfutter': 'pets', 'oat milk': 'chilled', 'ice cream': 'frozen', 'carrots': 'produce', 'toilet paper': 'household', 'Unbekanntes Markenprodukt': 'other' };
  for (const [name, expected] of Object.entries(examples)) assert.equal(detectShoppingCategory(name), expected, name);
});
test('category corrections survive quantity changes and can fall back to automatic detection', () => {
  assert.equal(shoppingProductKey('2 x 500 g Bio Äpfel'), 'bio apfel');
  assert.equal(shoppingProductKey('1,5 l Milch'), 'milch');
  assert.equal(shoppingProductKey('6 Eier'), 'eier');
  assert.equal(categoryFor('2 l Milch', { milch: 'drinks' }), 'drinks');
  assert.equal(categoryFor('2 l Milch', {}), 'chilled');
  assert.deepEqual(validateCategoryOverrides({ milch: 'drinks', wrong: 'invalid' }), {milch:'drinks'});
  assert.deepEqual(validateCategoryOverrides(null), {});
});
test('grouping has a stable aisle order and preserves all items and their identifiers', () => {
  const items = ['Wasser', 'Brot', 'Äpfel', 'unbekannt', 'Milch'].map((summary, n) => ({ uid: String(n), summary, status: 'needs_action' }));
  const groups = groupShoppingItems(items, {});
  assert.deepEqual(groups.map(g => g.id), ['produce', 'bakery', 'chilled', 'drinks', 'other']);
  assert.deepEqual(groups.flatMap(g => g.items).map(i => i.uid).sort(), items.map(i => i.uid).sort());
  assert.deepEqual(groupShoppingItems([], {}), []);
});

test('batch input preserves decimal quantities and product names with und, deduplicates', () => {
  assert.deepEqual(parseShoppingInput(' Milch, Brot; milch\n1,5 l Wasser,2 Eier\nObst und Gemüse'), ['Milch', 'Brot', '1,5 l Wasser', '2 Eier', 'Obst und Gemüse']);
  assert.deepEqual(parseShoppingInput(' , ;\n'), []);
});
test('frequent purchases rank first, completed items return, open items are excluded', () => {
  let history = learnPurchase([], 'Milch', 1);
  history = learnPurchase(history, 'Brot', 2);
  history = learnPurchase(history, 'milch', 3);
  assert.equal(history.find(p => p.name === 'milch').count, 2);
  assert.deepEqual(shoppingSuggestions(history, [], '', ['Eier']), ['milch', 'Brot', 'Eier']);
  assert.deepEqual(shoppingSuggestions(history, [{uid:'1',summary:'Milch',status:'needs_action'}, {uid:'2',summary:'Butter',status:'completed'}], 'b', []), ['Brot', 'Butter']);
});
test('corrupt browser storage is ignored', () => {
  globalThis.localStorage = { getItem: () => '{broken' };
  assert.deepEqual(readItems('test'), []);
  globalThis.localStorage.getItem = () => JSON.stringify([{uid: 3}, {name: 'x', count: -1, last: 0}]);
  assert.deepEqual(readItems('test'), []); assert.deepEqual(readPurchases('test'), []);
  delete globalThis.localStorage;
});
test('HA list discovery respects capabilities and availability', async () => {
  const conn = {request: async () => [{entity_id:'todo.groceries',state:'2',attributes:{friendly_name:'Groceries',supported_features:5}}, {entity_id:'todo.offline',state:'unavailable'}, {entity_id:'light.test',state:'on'}]};
  const lists = await fetchShoppingLists(conn);
  assert.equal(lists.length, 2); assert.equal(lists[0].features, 5); assert.equal(lists[1].available, false);
});
test('HA service response is requested and validated, errors are not empty lists', async () => {
  const items = [{uid:'abc',summary:'Milk',status:'needs_action'}];
  const conn = {request: async msg => { assert.equal(msg.return_response, true); assert.deepEqual(msg.target, {entity_id:'todo.test'}); return {response:{'todo.test':{items}}}; }};
  assert.deepEqual(await fetchShoppingItems(conn, 'todo.test'), items);
  await assert.rejects(fetchShoppingItems({request: async () => ({})}, 'todo.test'));
  await assert.rejects(fetchShoppingItems({request: async () => { throw new Error('Offline'); }}, 'todo.test'));
});
test('duplicate open items are skipped and completed ones updated by UID', async () => {
  const calls = []; const conn = {callService: async (...args) => calls.push(args)};
  await addShoppingItem(conn, 'todo.test', 'MILK', [{uid:'a',summary:'Milk',status:'needs_action'}], true);
  assert.equal(calls.length, 0);
  await addShoppingItem(conn, 'todo.test', 'Milk', [{uid:'b',summary:'Milk',status:'completed'}], true);
  assert.deepEqual(calls.pop(), ['todo','update_item','todo.test',{item:'b',status:'needs_action'}]);
  await addShoppingItem(conn, 'todo.test', 'Bread', [], false);
  assert.deepEqual(calls.pop(), ['todo','add_item','todo.test',{item:'Bread'}]);
});

/** Fake HA connection: answers get_states and todo get_items, records service calls. */
function fakeHA({ lists = [{entity_id:'todo.groceries',state:'1',attributes:{friendly_name:'Groceries',supported_features:7}}], items = [{uid:'a',summary:'Milk',status:'needs_action'}] } = {}) {
  const ha = { getStates: 0, getItems: 0, calls: [], failItems: false, lists, items, isConnected: true };
  ha.request = async msg => {
    if (msg.type === 'get_states') { ha.getStates++; return ha.lists; }
    if (msg.service === 'get_items') { ha.getItems++; if (ha.failItems) throw new Error('Timeout'); return {response:{[msg.target.entity_id]:{items:ha.items}}}; }
    throw new Error('unexpected ' + msg.type);
  };
  ha.callService = async (...args) => { ha.calls.push(args); };
  return ha;
}
test('polls fetch the list catalogue once and only the selected items afterwards', async () => {
  const ha = fakeHA(); const cache = { lists: null };
  for (let n = 0; n < 3; n++) {
    const poll = await pollShopping(ha, 'todo.groceries', cache);
    assert.equal(poll.items.length, 1); assert.equal(poll.lists[0].features, 7);
  }
  assert.equal(ha.getStates, 1); assert.equal(ha.getItems, 3);
  // A failed load clears the cache, so the next poll refreshes the lists.
  ha.failItems = true;
  await assert.rejects(pollShopping(ha, 'todo.groceries', cache));
  assert.equal(cache.lists, null);
  ha.failItems = false;
  await pollShopping(ha, 'todo.groceries', cache);
  assert.equal(ha.getStates, 2);
  // Clearing the cache (reconnect, manual refresh) has the same effect.
  cache.lists = null; await pollShopping(ha, 'todo.groceries', cache);
  assert.equal(ha.getStates, 3);
});
test('local list polls read the catalogue only, unavailable lists retry it', async () => {
  const ha = fakeHA({ lists: [{entity_id:'todo.groceries',state:'unavailable'}] }); const cache = { lists: null };
  assert.deepEqual(await pollShopping(ha, 'local', cache), { lists: [{id:'todo.groceries',name:'todo.groceries',features:0,available:false}], items: null });
  await pollShopping(ha, 'local', cache);
  assert.equal(ha.getStates, 1); assert.equal(ha.getItems, 0);
  const poll = await pollShopping(ha, 'todo.groceries', cache);
  assert.equal(poll.items, null); assert.equal(poll.lists.length, 1);
  assert.equal(cache.lists, null, 'an unavailable list is looked up again on the next poll');
  assert.equal(ha.getItems, 0);
  assert.equal(ha.getStates, 2, 'one catalogue request per poll while the list is unavailable');
});
test('selecting a list the cached catalogue shows as unavailable checks the catalogue again', async () => {
  const ha = fakeHA({ lists: [{entity_id:'todo.groceries',state:'unavailable'}] }); const cache = { lists: null };
  await pollShopping(ha, 'local', cache);
  ha.lists = [{entity_id:'todo.groceries',state:'2',attributes:{supported_features:7}}];
  const poll = await pollShopping(ha, 'todo.groceries', cache);
  assert.equal(poll.items.length, 1, 'items load at once instead of after the next poll');
  assert.equal(ha.getStates, 2); assert.equal(cache.lists[0].available, true);
  await pollShopping(ha, 'todo.groceries', cache);
  assert.equal(ha.getStates, 2, 'afterwards the cache is used again');
});
test('check-off changes the row at once, rolls back on failure and blocks polls while pending', async () => {
  const changes = new ShoppingChanges();
  let items = [{uid:'a',summary:'Milk',status:'needs_action'}, {uid:'b',summary:'Bread',status:'needs_action'}];
  const apply = update => { items = update(items); };
  let confirm; const sent = [];
  const before = changes.stamp();
  const run = changes.toggle(items[0], status => { sent.push(status); return new Promise((resolve, reject) => { confirm = { resolve, reject }; }); }, apply);
  assert.equal(items[0].status, 'completed', 'optimistic');
  assert.equal(items[1].status, 'needs_action');
  assert.deepEqual(sent, ['completed']);
  assert.ok(changes.pending.has('a'));
  const during = changes.stamp();
  assert.equal(changes.accepts(before), false, 'a poll started before the tap is dropped');
  assert.equal(changes.accepts(during), false, 'a poll during the change is dropped');
  assert.equal(await changes.toggle(items[0], async () => assert.fail('double tap must not send'), apply), false);
  confirm.resolve();
  assert.equal(await run, true);
  assert.equal(changes.pending.size, 0);
  assert.equal(changes.accepts(during), false, 'a poll that overlapped the change is still dropped');
  assert.equal(changes.accepts(changes.stamp()), true);
  assert.equal(items[0].status, 'completed');

  await assert.rejects(changes.toggle(items[1], async () => { throw new Error('Offline'); }, apply));
  assert.equal(items[1].status, 'needs_action', 'rolled back');
  assert.equal(changes.pending.size, 0);
});
test('removal uses the todo delete services by UID', async () => {
  const ha = fakeHA();
  await removeShoppingItems(ha, 'todo.groceries', ['a', 'b']);
  await removeShoppingItems(ha, 'todo.groceries', []);
  await removeCompletedShoppingItems(ha, 'todo.groceries');
  assert.deepEqual(ha.calls, [['todo','remove_item','todo.groceries',{item:['a','b']}], ['todo','remove_completed_items','todo.groceries']]);
});
test('the poll keeps its rhythm until Home Assistant announces changes, then it is only a safety net', () => {
  assert.equal(pollDue(false, 15_000), true, 'refused or not answered yet');
  assert.equal(pollDue(true, 15_000), false); assert.equal(pollDue(true, 45_000), false);
  assert.equal(pollDue(true, 59_900), true, 'the fourth tick loads again');
});
test('watching a list subscribes to its items and works without subscriptions', () => {
  const sent = []; let push, ended = 0, changes = 0;
  const stop = watchShoppingList({ subscribe: (msg, onEvent) => { sent.push(msg); push = onEvent; return () => { ended++; }; } }, 'todo.groceries', () => { changes++; });
  assert.deepEqual(sent, [{ type: 'todo/item/subscribe', entity_id: 'todo.groceries' }]);
  push({ items: [] }); assert.equal(changes, 1);
  push({ items: [] }); assert.equal(changes, 1, 'the same items again are no change');
  push({ items: [{ uid: 'a' }] }); push({ items: [] }); assert.equal(changes, 3);
  stop(); assert.equal(ended, 1);
  watchShoppingList({}, 'todo.groceries', () => assert.fail('demo connections do not push'))();
});
