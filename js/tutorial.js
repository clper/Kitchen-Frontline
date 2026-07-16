var TD = globalThis.TD = globalThis.TD || {};

// 首局新手引导：advance/comboHint 为纯函数（Node 可测）；DOM 只出现在 start/render/skip 方法体内
(function () {
  const KEY = 'kf_tutorial_done';

  function isDone() {
    try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
  }
  function markDone() {
    try { localStorage.setItem(KEY, '1'); } catch (e) {}
  }

  TD.tutorial = {
    // 步骤：0 摆输出塔 → 1 凑配方 → 2 开波 → 3 等待抽卡(无气泡) → 4 选卡 → 5 完成
    step: 5,

    // 起手食材里能凑出的第一个双塔配方（无则 null）
    comboHint(unlocked) {
      const cfg = TD.config;
      const r = cfg.RECIPES.find(r => r.combo.length === 2 && r.combo.every(t => unlocked.includes(t)));
      if (!r) return null;
      return { a: cfg.TOWERS[r.combo[0]], b: cfg.TOWERS[r.combo[1]], recipe: r };
    },

    // 纯逻辑：当前步骤 + 事件 → 新步骤（只进不退，含跳步容错）
    advance(step, ev, s) {
      if (step >= 5) return step;
      if (ev.type === 'pick') return 5;
      if (ev.type === 'draft') return 4;
      if (ev.type === 'wavestart') return Math.max(step, 3);
      if (ev.type === 'discover' && step <= 1) return 2;
      if (ev.type === 'place') {
        if (step === 0 && TD.config.TOWERS[ev.tower.type].cls === 'output') return 1;
        if (step === 1 && !this.comboHint(s.unlocked)) return 2;   // 起手凑不出配方：摆第 2 座塔即推进
      }
      return step;
    },

    // ——— 表现层（浏览器专用）———
    start(s) {
      this.step = isDone() ? 5 : 0;
      this.render(s);
    },
    onEvent(ev, s) {
      const next = this.advance(this.step, ev, s);
      if (next === this.step) return;
      this.step = next;
      if (next === 5) markDone();
      this.render(s);
    },
    skip() {
      markDone();
      this.step = 5;
      this.render(null);
    },
    text(s) {
      if (this.step === 0) return '👉 点塔栏里的红色输出食材，再点路边空地摆下';
      if (this.step === 1) {
        const h = this.comboHint(s ? s.unlocked : []);
        return h ? '👉 把 ' + h.a.emoji + h.a.name + ' 摆在 ' + h.b.emoji + h.b.name + ' 旁边试试……🍳'
                 : '👉 有些食材放在一起会有奇妙反应，摆第二座塔试试';
      }
      if (this.step === 2) return '👉 点『开饭！🍳』迎接饿货';
      if (this.step === 4) return '👉 选一张卡强化本局，跳过可换金币';
      return null;   // 3/5：无气泡
    },
    render(s) {
      if (typeof document === 'undefined') return;
      const tip = document.getElementById('tutorialTip');
      if (!tip) return;
      const msg = this.text(s);
      if (!msg) { tip.classList.add('hidden'); return; }
      document.getElementById('tutorialText').textContent = msg;
      tip.classList.remove('hidden');
    },
  };
})();
