const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, href } = require('../market-route-core.js');
const known = ['FOREXCOM:SPXUSD', 'XETR:DAX'];
test('legacy aliases normalize to catalog symbols', () => {
  assert.deepEqual(parse('/mercados?activo=%20dax%20#seguimiento', known), { requested: true, valid: true, symbol: 'XETR:DAX', href: '/mercados?activo=XETR%3ADAX#seguimiento' });
});
test('unknown and external-looking symbols cannot generate a route', () => {
  for (const value of ['UNKNOWN', 'https://example.com', '']) {
    assert.deepEqual(parse('/mercados?activo=' + encodeURIComponent(value), known), { requested: true, valid: false, symbol: null, href: null });
  }
});
test('explicit query takes precedence over fragment widget symbol', () => {
  assert.equal(parse('/mercados?activo=DAX#cotizacion?tvwidgetsymbol=SPXUSD', known).symbol, 'XETR:DAX');
});
test('route builder encodes symbols and restricts section', () => {
  assert.equal(href('A&B', 'https://example.com'), '/mercados?activo=A%26B#cotizacion');
});
