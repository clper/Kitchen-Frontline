var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  const PATH_SET = new Set(cfg.PATH.map(([c, r]) => c + ',' + r));
  TD.grid = {
    inBounds(c, r) { return c >= 0 && c < cfg.COLS && r >= 0 && r < cfg.ROWS; },
    isPath(c, r) { return PATH_SET.has(c + ',' + r); },
    neighbors(c, r) {
      return [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]].filter(([a, b]) => this.inBounds(a, b));
    },
    center(c, r) { return { x: (c + 0.5) * cfg.TILE, y: (r + 0.5) * cfg.TILE }; },
    cellFromPixel(x, y) {
      const c = Math.floor(x / cfg.TILE), r = Math.floor(y / cfg.TILE);
      return this.inBounds(c, r) ? { col: c, row: r } : null;
    },
    canPlace(towers, c, r) {
      return this.inBounds(c, r) && !this.isPath(c, r) &&
        !towers.some(t => t.col === c && t.row === r);
    },
  };
})();
