var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  const $ = id => document.getElementById(id);
  TD.uiState = { selectedType: null, hoverCell: null, selectedTowerId: null, codexOpen: false, codexTab: 'recipes' };

  TD.ui = {
    state: null,
    setState(s) {
      this.state = s;
      TD.uiState.selectedType = null; TD.uiState.hoverCell = null;
      this.selectTower(null);
      this.hideDraft();
      this.hideCodex();
      this.rebuildBar();
      this.refreshBar();
    },

    // 选中/取消选中场上的塔：定位并显示"卖出"按钮
    selectTower(id) {
      TD.uiState.selectedTowerId = id;
      const btn = $('sellBtn');
      const t = id && this.state ? this.state.towers.find(t => t.id === id) : null;
      if (!t) { btn.classList.add('hidden'); return; }
      const c = TD.grid.center(t.col, t.row);
      const refund = Math.floor(cfg.TOWERS[t.type].cost * cfg.SELL_RATE);
      btn.textContent = '卖出 💰' + refund;
      btn.style.left = c.x + 'px';
      btn.style.top = Math.min(c.y + 34, cfg.ROWS * cfg.TILE - 34) + 'px';
      btn.classList.remove('hidden');
    },

    init(onRestart) {
      this.rebuildBar();

      // 画布交互
      const canvas = $('game');
      canvas.addEventListener('mousemove', ev => {
        const r = canvas.getBoundingClientRect();
        const x = (ev.clientX - r.left) * (canvas.width / r.width);
        const y = (ev.clientY - r.top) * (canvas.height / r.height);
        TD.uiState.hoverCell = TD.grid.cellFromPixel(x, y);
      });
      canvas.addEventListener('mouseleave', () => { TD.uiState.hoverCell = null; });
      canvas.addEventListener('click', () => {
        const sel = TD.uiState.selectedType, cell = TD.uiState.hoverCell;
        if (!cell) return;
        if (sel) {   // 手里有卡：摆塔
          if (TD.game.buyTower(this.state, sel, cell.col, cell.row)) {
            if (this.state.gold < TD.game.costOf(this.state, sel)) TD.uiState.selectedType = null; // 买不起下一座就自动取消
            this.refreshBar();
          }
          return;
        }
        // 空手：点到已摆的塔 → 选中（再点同一座取消），点空地 → 取消
        const hit = this.state.towers.find(t => t.col === cell.col && t.row === cell.row);
        this.selectTower(hit && hit.id !== TD.uiState.selectedTowerId ? hit.id : null);
      });
      canvas.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        TD.uiState.selectedType = null; this.selectTower(null); this.refreshBar();
      });
      document.addEventListener('keydown', ev => {
        if (ev.key === 'Escape') {
          if (TD.uiState.codexOpen) { this.hideCodex(); return; }
          TD.uiState.selectedType = null; this.selectTower(null); this.refreshBar();
        }
      });

      $('sellBtn').onclick = () => {
        const id = TD.uiState.selectedTowerId;
        if (id && TD.game.sellTower(this.state, id)) {
          this.selectTower(null);
          this.refreshBar();
        }
        $('sellBtn').blur();   // 防止空格键（暂停快捷键）误触发按钮
      };
      $('startBtn').onclick = () => TD.game.skipPrep(this.state);
      $('draftSkip').onclick = () => TD.game.skipDraft(this.state);
      $('codexBtn').onclick = () => {
        if (TD.uiState.codexOpen) this.hideCodex(); else this.showCodex();
        $('codexBtn').blur();
      };
      $('codexClose').onclick = () => this.hideCodex();
      document.querySelectorAll('.codexTab').forEach(b => {
        b.onclick = () => { TD.uiState.codexTab = b.dataset.tab; this.renderCodex(); };
      });
      $('tutorialClose').onclick = () => TD.tutorial.skip();
      $('restartBtn').onclick = onRestart;
    },

    // 塔栏只显示已解锁食材；解锁/折扣变化后重建
    rebuildBar() {
      if (!this.state) return;
      const bar = $('towerBar');
      bar.innerHTML = '';
      for (const key of this.state.unlocked) {
        const d = cfg.TOWERS[key];
        const btn = document.createElement('button');
        btn.className = 'towerCard';
        btn.dataset.type = key;
        btn.innerHTML =
          '<span class="emoji">' + d.emoji + '</span>' +
          '<span class="tname">' + d.name + '</span>' +
          '<span class="cost">💰' + TD.game.costOf(this.state, key) + '</span>';
        btn.onclick = () => {
          if (this.state.gold < TD.game.costOf(this.state, key)) {
            btn.classList.remove('shake'); void btn.offsetWidth; btn.classList.add('shake');
            return;
          }
          this.selectTower(null);
          TD.uiState.selectedType = TD.uiState.selectedType === key ? null : key;
          this.refreshBar();
        };
        bar.appendChild(btn);
      }
      this.refreshBar();
    },

    refreshBar() {
      if (!this.state) return;
      document.querySelectorAll('.towerCard').forEach(b => {
        b.classList.toggle('selected', TD.uiState.selectedType === b.dataset.type);
        b.classList.toggle('disabled', this.state.gold < TD.game.costOf(this.state, b.dataset.type));
      });
    },

    showDraft(options) {
      const box = $('draftCards');
      box.innerHTML = '';
      const RTAG = { common: '普通', rare: '稀有', legend: '传说' };
      options.forEach((c, i) => {
        const el = document.createElement('div');
        el.className = 'draftCard ' + c.rarity;
        el.innerHTML =
          '<span class="dTag">' + RTAG[c.rarity] + '</span>' +
          '<span class="dEmoji">' + c.emoji + '</span>' +
          '<span class="dName">' + c.name + '</span>' +
          '<span class="dDesc">' + c.desc + '</span>';
        el.onclick = () => TD.game.pickCard(this.state, i);
        box.appendChild(el);
      });
      $('draftOverlay').classList.remove('hidden');
    },
    hideDraft() { $('draftOverlay').classList.add('hidden'); },
    showCodex() {
      TD.uiState.codexOpen = true;
      this.renderCodex();
      $('codexOverlay').classList.remove('hidden');
    },
    hideCodex() {
      TD.uiState.codexOpen = false;
      $('codexOverlay').classList.add('hidden');
    },
    renderCodex() {
      const d = TD.codex.data(this.state);
      const tab = TD.uiState.codexTab;
      document.querySelectorAll('.codexTab').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
      $('codexProgress').textContent = tab === 'recipes' ? '已发现 ' + d.recipeFound + ' / ' + d.recipeTotal : '';
      const grid = $('codexGrid');
      grid.innerHTML = '';
      const items = tab === 'recipes' ? d.recipes : tab === 'ingredients' ? d.ingredients : d.enemies;
      for (const it of items) {
        const el = document.createElement('div');
        el.className = 'codexCard'
          + (it.discovered === false ? ' locked' : '')
          + (it.legend && it.discovered ? ' legendCard' : '');
        let html = '<span class="cEmoji">' + it.emoji + '</span>'
                 + '<span class="cName">' + it.name + '</span>';
        if (tab === 'recipes' && it.combo) html += '<span class="cCombo">' + it.combo.join(' + ') + '</span>';
        if (tab === 'ingredients') html += '<span class="cCombo">💰' + it.cost + '</span>';
        html += '<span class="cDesc">' + it.desc + '</span>';
        el.innerHTML = html;
        if (tab === 'ingredients') el.style.borderColor = it.color;
        grid.appendChild(el);
      }
    },

    sync(s) {
      $('gold').textContent = '💰 ' + Math.floor(s.gold);
      $('lives').textContent = '❤️ ' + (cfg.LEAK_LIMIT + s.upgrades.leakBonus - s.leaks);
      $('wave').textContent =
        s.phase === 'PREP' ? '⏳ 第 ' + (s.waveIndex + 2) + ' 波 ' + Math.ceil(s.prepLeft) + 's' :
        s.phase === 'COMBAT' ? '🍽️ 第 ' + (s.waveIndex + 1) + '/' + cfg.WAVES.length + ' 波' : '—';
      $('startBtn').style.visibility = s.phase === 'PREP' ? 'visible' : 'hidden';
      this.refreshBar();
    },

    goldPop() {
      const g = $('gold');
      g.classList.remove('pop'); void g.offsetWidth; g.classList.add('pop');
    },
    banner(text) {
      const b = $('banner');
      b.textContent = text;
      b.classList.remove('hidden', 'anim'); void b.offsetWidth; b.classList.add('anim');
    },
    toast(html, cls) {
      const t = document.createElement('div');
      t.className = 'toast ' + (cls || '');
      t.innerHTML = html;
      $('toasts').appendChild(t);
      setTimeout(() => t.remove(), 3200);
    },
    gameOver(won) {
      $('overlay').classList.remove('hidden');
      $('overlayTitle').textContent = won ? '🎉 大厨获胜！' : '😵 厨房沦陷…';
      $('overlayDesc').textContent = won ? '所有饿货都被喂（打）饱了！' : '溜进来的饿货太多啦，再试一次！';
    },
    hideOverlay() { $('overlay').classList.add('hidden'); },
  };
})();
