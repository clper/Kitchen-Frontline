var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  TD.enemies = {
    buildWaypoints() {
      const T = cfg.TILE;
      const pts = cfg.PATH.map(([c, r]) => ({ x: (c + 0.5) * T, y: (r + 0.5) * T }));
      const first = pts[0], last = pts[pts.length - 1];
      return [{ x: first.x - T, y: first.y }, ...pts, { x: last.x + T, y: last.y }];
    },
    make(type, id) {
      const d = cfg.ENEMIES[type];
      return {
        id, type, hp: d.hp, maxHp: d.hp, speed: d.speed, gold: d.gold, radius: d.radius,
        x: 0, y: 0, wp: 0, slow: 1, burnTime: 0, burnDps: 0, flash: 0,
        traveled: 0, dead: false, leaked: false,
        holdT: 0, frozenT: 0, corrodeT: 0, corrodeDps: 0,
        abT: 0, abMult: 1, hitSlowT: 0, hitSlowMult: 1,
        eaten: {}, summonIdx: 0,
        wobble: Math.random() * Math.PI * 2,
      };
    },
    advance(e, dt, wps) {
      if (e.dead || e.leaked) return;
      let dist = e.speed * e.slow * dt;
      while (dist > 0 && e.wp < wps.length - 1) {
        const t = wps[e.wp + 1];
        const dx = t.x - e.x, dy = t.y - e.y;
        const len = Math.hypot(dx, dy);
        if (len <= dist) { e.x = t.x; e.y = t.y; e.wp++; e.traveled += len; dist -= len; }
        else { e.x += dx / len * dist; e.y += dy / len * dist; e.traveled += dist; dist = 0; }
      }
      if (e.wp >= wps.length - 1) e.leaked = true;
    },
    hit(e, dmg) {
      if (e.dead) return false;
      e.hp -= dmg; e.flash = 0.12;
      if (e.hp <= 0) { e.dead = true; return true; }
      return false;
    },
    isImmune(e, tag) {
      const d = cfg.ENEMIES[e.type];
      return !!(d.immune && d.immune.includes(tag));
    },
    // 沿路径后退 dist 像素，钳制在起点；e.wp 恒为“当前段起点”下标
    moveBack(e, dist, wps) {
      while (dist > 0) {
        const back = wps[e.wp];
        const dx = back.x - e.x, dy = back.y - e.y;
        const len = Math.hypot(dx, dy);
        if (len === 0) {
          if (e.wp === 0) return;
          e.wp--;
          continue;
        }
        if (len >= dist) {
          e.x += dx / len * dist; e.y += dy / len * dist;
          e.traveled = Math.max(0, e.traveled - dist);
          return;
        }
        e.x = back.x; e.y = back.y;
        e.traveled = Math.max(0, e.traveled - len);
        dist -= len;
        if (e.wp === 0) return;
        e.wp--;
      }
    },
  };
})();
