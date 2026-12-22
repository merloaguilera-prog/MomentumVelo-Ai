(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MomentumRadarHistory = factory();
})(typeof window === "object" ? window : globalThis, function () {
  "use strict";
  const PRODUCTS = ["BTC-USD", "ETH-USD", "SOL-USD"];
  const DIRECTIONS = ["up", "down"];
  const LIMIT = 20;
  const validTime = value => Number.isFinite(value) && Math.abs(value) <= 8.64e15;
  function clean(s) {
    if (!s || !PRODUCTS.includes(s.product) || !DIRECTIONS.includes(s.direction)
        || !validTime(s.time) || !validTime(s.baselineTime) || s.baselineTime > s.time
        || !Number.isFinite(s.price) || s.price <= 0 || !Number.isFinite(s.baselinePrice) || s.baselinePrice <= 0
        || !Number.isFinite(s.change) || !Number.isFinite(s.threshold) || s.threshold < .1 || s.threshold > 10
        || ![60, 300, 900].includes(s.windowSeconds) || ![0, 1000, 3000].includes(s.confirmationMs)
        || (s.direction === "up" ? s.change < s.threshold : s.change > -s.threshold)
        || s.time - s.baselineTime < s.windowSeconds * 1000
        || s.time - s.baselineTime > (s.windowSeconds + 2) * 1000) return null;
    return { product: s.product, direction: s.direction, time: s.time, price: s.price,
      baselineTime: s.baselineTime, baselinePrice: s.baselinePrice, change: s.change,
      threshold: s.threshold, windowSeconds: s.windowSeconds, confirmationMs: s.confirmationMs };
  }
  function create() {
    let rows = [];
    function add(signal) {
      const row = clean(signal);
      if (!row || rows.some(s => s.product === row.product && s.time === row.time && s.direction === row.direction)) return false;
      rows = [row, ...rows].sort((a, b) => b.time - a.time).slice(0, LIMIT);
      return true;
    }
    function list(product = "all", direction = "all") {
      if (!(product === "all" || PRODUCTS.includes(product)) || !(direction === "all" || DIRECTIONS.includes(direction))) return [];
      return rows.filter(s => (product === "all" || s.product === product) &&
        (direction === "all" || s.direction === direction)).map(s => ({ ...s }));
    }
    function clear() { rows = []; }
    function csv(product, direction) {
      const data = list(product, direction);
      const header = "source,kind,product,direction,observed_at_utc,price_usd,baseline_at_utc,baseline_price_usd,change_percent,threshold_percent,window_seconds,confirmation_ms";
      const lines = data.map(s => ["COINBASE_EXCHANGE", "observed_movement", s.product, s.direction,
        new Date(s.time).toISOString(), s.price, new Date(s.baselineTime).toISOString(), s.baselinePrice,
        s.change, s.threshold, s.windowSeconds, s.confirmationMs].join(","));
      return [header, ...lines].join("\r\n") + "\r\n";
    }
    return { add, list, clear, csv, size: () => rows.length };
  }
  return { create, LIMIT };
});
