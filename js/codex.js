var TD = globalThis.TD = globalThis.TD || {};

// 图鉴：跨局发现状态（配方/敌人）。逻辑层，禁 DOM；存储可注入（Node 测试传假存储）。
(function () {
  const KEY = 'kf_codex';

  // 默认存储：浏览器 localStorage；Node/隐私模式下取不到 → null（仅内存态）
  function defaultStorage() {
    try { if (typeof localStorage !== 'undefined' && localStorage) return localStorage; } catch (e) {}
    return null;
  }

  TD.codex = {
    storage: null,
    found: { recipes: {}, enemies: {} },

    init(storage) {
      this.storage = storage === undefined ? defaultStorage() : storage;
      this.found = { recipes: {}, enemies: {} };
      this.load();
    },
    load() {
      if (!this.storage) return;
      let raw = null;
      try { raw = this.storage.getItem(KEY); } catch (e) { return; }
      if (!raw) return;
      let data;
      try { data = JSON.parse(raw); } catch (e) { return; }   // 损坏 → 视为空记录
      if (!data || typeof data !== 'object') return;
      for (const id of Array.isArray(data.r) ? data.r : []) this.found.recipes[id] = true;
      for (const id of Array.isArray(data.e) ? data.e : []) this.found.enemies[id] = true;
    },
    save() {
      if (!this.storage) return;
      try {
        this.storage.setItem(KEY, JSON.stringify({
          r: Object.keys(this.found.recipes), e: Object.keys(this.found.enemies),
        }));
      } catch (e) {}
    },
    record(kind, id) {
      const box = kind === 'recipe' ? this.found.recipes : this.found.enemies;
      if (box[id]) return;
      box[id] = true;
      this.save();
    },
    consume(events) {
      for (const ev of events) {
        if (ev.type === 'discover') this.record('recipe', ev.recipe);
        else if (ev.type === 'seen') this.record('enemy', ev.enemy);
      }
    },

    // 图鉴视图数据：合并本局 s.discovered（隐私模式兜底），并落实打码规则
    data(s) {
      const cfg = TD.config;
      const gotR = id => !!(this.found.recipes[id] || (s && s.discovered && s.discovered[id]));
      const recipes = cfg.RECIPES.map(r => {
        const got = gotR(r.id);
        const secret = r.hidden && !got;   // 隐藏且未发现：全遮
        return {
          id: r.id, discovered: got, hidden: !!r.hidden, legend: !!r.legend,
          name: secret ? '???' : r.name,
          emoji: secret ? '❓' : r.emoji,
          combo: secret ? null : r.combo.map(t => cfg.TOWERS[t].emoji),
          desc: got ? r.desc : '？？？',
        };
      });
      const ingredients = Object.keys(cfg.TOWERS).map(k => {
        const d = cfg.TOWERS[k];
        return { type: k, name: d.name, emoji: d.emoji, cls: d.cls, color: d.color, cost: d.cost, desc: d.desc };
      });
      const enemies = Object.keys(cfg.ENEMIES).map(k => {
        const d = cfg.ENEMIES[k];
        const got = !!this.found.enemies[k];
        return { type: k, discovered: got,
                 name: got ? d.name : '???', emoji: got ? d.emoji : '❓', desc: got ? d.desc : '？？？' };
      });
      return { recipes, ingredients, enemies,
               recipeFound: recipes.filter(r => r.discovered).length, recipeTotal: recipes.length };
    },
  };

  TD.codex.init();   // 加载即初始化（浏览器读 localStorage；Node 下自动降级为内存态）
})();
