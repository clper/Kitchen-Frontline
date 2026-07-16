var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  const rng = () => TD.game.rng();
  const pickFrom = arr => arr[Math.floor(rng() * arr.length) % arr.length];

  const lockedIngredients = s => Object.keys(cfg.TOWERS).filter(k => !s.unlocked.includes(k));

  function ingredientCard(type) {
    const d = cfg.TOWERS[type];
    return { kind: 'ingredient', type, rarity: d.cost >= 60 ? 'rare' : 'common',
             name: d.name, emoji: d.emoji, desc: '解锁食材：' + d.name + '（💰' + d.cost + '）' };
  }
  function rollRarity() {
    const r = rng(), p = cfg.DRAFT.rarity;
    return r < p.legend ? 'legend' : r < p.legend + p.rare ? 'rare' : 'common';
  }
  function upgradeCard() {
    const rarity = rollRarity();
    const u = pickFrom(cfg.UPGRADES.filter(x => x.rarity === rarity));
    return { kind: 'upgrade', id: u.id, rarity, name: u.name, emoji: u.emoji, desc: u.desc };
  }
  function emergencyCard() {
    const e = pickFrom(cfg.EMERGENCY);
    return { kind: 'emergency', id: e.id, rarity: 'common', name: e.name, emoji: e.emoji, desc: e.desc };
  }
  function rollOne(s) {
    const w = cfg.DRAFT.weights;
    const r = rng();
    if (r < w.ingredient) {
      const pool = lockedIngredients(s);
      if (pool.length) return ingredientCard(pickFrom(pool));
      return upgradeCard();               // 食材抽空 → 降级为强化
    }
    if (r < w.ingredient + w.upgrade) return upgradeCard();
    return emergencyCard();
  }
  const keyOf = c => c.kind + ':' + (c.type || c.id);

  TD.cards = {
    rollOptions(s) {
      const opts = [];
      // 保底：无任何输出类食材时，第 1 张强制输出食材
      if (!s.unlocked.some(k => cfg.TOWERS[k].cls === 'output')) {
        const outs = lockedIngredients(s).filter(k => cfg.TOWERS[k].cls === 'output');
        if (outs.length) opts.push(ingredientCard(pickFrom(outs)));
      }
      let guard = 0;
      while (opts.length < 3 && guard++ < 60) {
        const c = rollOne(s);
        if (opts.some(o => keyOf(o) === keyOf(c))) continue;   // 同屏去重
        opts.push(c);
      }
      while (opts.length < 3) opts.push(emergencyCard());       // 理论兜底
      return opts;
    },
    apply(s, c) {
      if (c.kind === 'ingredient') { s.unlocked.push(c.type); return; }
      if (c.kind === 'upgrade') { this.applyUpgrade(s, cfg.UPGRADES.find(u => u.id === c.id)); return; }
      this.applyInstant(s, cfg.EMERGENCY.find(e => e.id === c.id));
    },
    applyUpgrade(s, u) {
      const ef = u.effect;
      if (ef.kind === 'towerStat') s.upgrades.towerStats.push(ef);
      else if (ef.kind === 'global')
        s.upgrades[ef.key] = ef.op === 'add' ? s.upgrades[ef.key] + ef.value : s.upgrades[ef.key] * ef.value;
      else if (ef.kind === 'instant') { this.applyInstant(s, u); return; }
      TD.game.recomputeReactions(s);   // 重烘焙 eff（towerStat/ctrlDuration 等立即生效）
    },
    applyInstant(s, e) {
      const ef = e.effect;
      if (ef.key === 'gold') s.gold += ef.value;
      else if (ef.key === 'heal') s.leaks = Math.max(0, s.leaks - ef.value);
      else if (ef.key === 'slowNextWave') s.slowWave = { wave: s.waveIndex + 1, mult: ef.value };
      else if (ef.key === 'freeRecipe') TD.game.placeFreeRecipe && TD.game.placeFreeRecipe(s);
      // ↑ 守卫：placeFreeRecipe 在 Task 4 才实现，Task 3 的随机抽卡测试可能抽到此卡
    },
  };
})();
