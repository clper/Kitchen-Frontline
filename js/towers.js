var TD = globalThis.TD = globalThis.TD || {};

(function () {
  TD.towers = {
    make(type, col, row, id) {
      return { id, type, col, row, cooldown: 0, rateMult: 1 };
    },
    adjacent(a, b) { return Math.abs(a.col - b.col) + Math.abs(a.row - b.row) === 1; },
    detectReactions(towers) {
      const res = { stirfries: [], goos: [], cakes: [] };
      for (const t of towers) {
        if (t.type === 'oil' && towers.some(o => o.type === 'chili' && this.adjacent(t, o)))
          res.stirfries.push({ oilId: t.id });
        if (t.type === 'flour' && towers.some(o => o.type === 'ice' && this.adjacent(t, o)))
          res.goos.push({ flourId: t.id });
      }
      // 蛋糕：蛋+面粉+辣椒三塔连通（3 节点的相邻图有 ≥2 条边必连通），贪心取不相交组合
      const used = new Set();
      const byType = ty => towers.filter(t => t.type === ty && !used.has(t.id));
      for (const egg of byType('egg')) {
        let found = null;
        for (const fl of byType('flour')) {
          for (const ch of byType('chili')) {
            if (this.trioConnected([egg, fl, ch])) { found = [egg, fl, ch]; break; }
          }
          if (found) break;
        }
        if (found) {
          found.forEach(t => used.add(t.id));
          res.cakes.push({ ids: found.map(t => t.id) });
        }
      }
      return res;
    },
    trioConnected(trio) {
      let edges = 0;
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++)
          if (this.adjacent(trio[i], trio[j])) edges++;
      return edges >= 2; // 3 个节点、≥2 条边必然连通；0 或 1 条边必不连通
    },
    acquireTarget(tower, enemies, rangePx, cx, cy) {
      let best = null;
      for (const e of enemies) {
        if (e.dead || e.leaked) continue;
        if (Math.hypot(e.x - cx, e.y - cy) > rangePx) continue;
        if (!best || e.traveled > best.traveled) best = e;
      }
      return best;
    },
  };
})();
