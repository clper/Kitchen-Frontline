var TD = globalThis.TD = globalThis.TD || {};

(function () {
  TD.towers = {
    make(type, col, row, id) {
      return { id, type, col, row, cooldown: 0, eff: null };
    },
    adjacent(a, b) { return Math.abs(a.col - b.col) + Math.abs(a.row - b.row) === 1; },

    // 数据驱动检测：遍历 RECIPES，返回实例数组 [{recipeId, ids, anchorId}]
    detectReactions(towers) {
      const out = [];
      for (const r of TD.config.RECIPES) {
        if (r.combo.length === 2) {
          const [a, b] = r.combo;
          for (const t of towers) {
            if (t.type !== a) continue;
            const mate = towers.find(o => o.type === b && this.adjacent(t, o));
            if (mate) out.push({ recipeId: r.id, ids: [t.id, mate.id], anchorId: t.id });
          }
        } else {
          // 三塔：诱导子图连通（3 节点 ≥2 边），贪心取不相交组合
          const used = new Set();
          const cands = ty => towers.filter(t => t.type === ty && !used.has(t.id));
          let found = true;
          while (found) {
            found = false;
            outer:
            for (const t1 of cands(r.combo[0]))
              for (const t2 of cands(r.combo[1]))
                for (const t3 of cands(r.combo[2])) {
                  if (this.trioConnected([t1, t2, t3])) {
                    [t1, t2, t3].forEach(t => used.add(t.id));
                    out.push({ recipeId: r.id, ids: [t1.id, t2.id, t3.id], anchorId: t1.id });
                    found = true;
                    break outer;
                  }
                }
          }
        }
      }
      return out;
    },
    trioConnected(trio) {
      let edges = 0;
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++)
          if (this.adjacent(trio[i], trio[j])) edges++;
      return edges >= 2;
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
