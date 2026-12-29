const test = require('node:test');
const assert = require('node:assert/strict');
const { create, LIMIT } = require('../radar-history.js');
const time = Date.parse('2026-01-02T03:04:05Z');
function signal({ product = 'BTC-USD', direction = 'up', at = time } = {}) {
  return { product, direction, time: at, baselineTime: at - 60000,
    price: direction === 'up' ? 101 : 99, baselinePrice: 100,
    change: direction === 'up' ? 1 : -1, threshold: .5, windowSeconds: 60, confirmationMs: 0 };
}
test('records observed movement only, copies input and returns defensive copies', () => {
  const h = create(), s = signal();
  assert.ok(h.add(s));
  s.price = 999;
  const rows = h.list();
  assert.equal(rows[0].price, 101);
  rows[0].price = 500;
  assert.equal(h.list()[0].price, 101);
  assert.equal(h.add(signal()), false);
});
test('filters product and direction independently with newest observations first', () => {
  const h = create();
  h.add(signal()); h.add(signal({ direction: 'down', at: time + 100000 }));
  h.add(signal({ product: 'ETH-USD', direction: 'down', at: time + 200000 }));
  assert.deepEqual(h.list('all','down').map(s => s.product), ['ETH-USD','BTC-USD']);
  assert.equal(h.list('BTC-USD','down').length, 1);
  assert.equal(h.list('all','up').length, 1);
  assert.equal(h.list('UNKNOWN').length, 0);
});
test('retains the twenty most recent alerts even when markets deliver interleaved times', () => {
  const h = create();
  for(let i=LIMIT+4;i>=0;i--) h.add(signal({ at: time+i*60000 }));
  assert.equal(h.size(), LIMIT);
  assert.equal(h.list()[0].time, time+(LIMIT+4)*60000);
  assert.equal(h.list().at(-1).time, time+5*60000);
});
test('CSV preserves UTC, actual prices, thresholds and filtering without fabricated rows', () => {
  const h = create(); h.add(signal()); h.add(signal({ product: 'SOL-USD', direction: 'down', at: time+60000 }));
  const c = h.csv('SOL-USD','down');
  assert.match(c, /source,kind,product,direction,observed_at_utc/);
  assert.match(c, /COINBASE_EXCHANGE,observed_movement,SOL-USD,down,2026-01-02T03:05:05.000Z,99,2026-01-02T03:04:05.000Z,100,-1,0.5,60,0/);
  assert.doesNotMatch(c, /BTC-USD/);
  assert.equal(c.trim().split('\r\n').length, 2);
});
test('rejects malformed, mislabeled and out-of-range observations', () => {
  const h = create();
  for (const bad of [{ product: '=BAD' }, { direction: 'neutral' }, { time: NaN }, { price: Infinity }, { change: -.1 }, { threshold: 100 }, { baselineTime: time+1 }, { baselineTime: time-999999 }]) {
    assert.equal(h.add({ ...signal(), ...bad }), false);
  }
  assert.equal(h.size(), 0);
});
test('clear affects only this session and export never invents historical observations', () => {
  const h=create(), second=create(); h.add(signal());second.add(signal());h.clear();
  assert.equal(h.size(),0);assert.equal(second.size(),1);
  assert.equal(h.csv().trim().split('\r\n').length,1);
});
test('the actual page loads the history script before the controller and caches public assets only', () => {
  const fs = require('node:fs'), html = fs.readFileSync(require.resolve('../radar.html'), 'utf8');
  const worker = fs.readFileSync(require.resolve('../service-worker.js'), 'utf8');
  assert.ok(html.indexOf('src="/radar-history.js"') >= 0);
  assert.ok(html.indexOf('src="/radar-history.js"') < html.indexOf('src="/radar.js"'));
  for (const id of ['controls','asset','direction','export','clear','status']) {
    assert.equal((html.match(new RegExp('id="radar-history-'+id+'"','g'))||[]).length,1);
  }
  assert.match(worker, /"\/radar-history.js"/);
  assert.match(worker, /momentumvelo-public-v13/);
});
