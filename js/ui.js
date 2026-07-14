var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  const $ = id => document.getElementById(id);
  TD.uiState = { selectedType: null, hoverCell: null };

  TD.ui = {
    state: null,
    setState(s) { this.state = s; TD.uiState.selectedType = null; TD.uiState.hoverCell = null; this.refreshBar(); },

    init(onRestart) {
      // 塔栏卡片
      const bar = $('towerBar');
      bar.innerHTML = '';
      for (const [key, d] of Object.entries(cfg.TOWERS)) {
        const btn = document.createElement('button');
        btn.className = 'towerCard';
        btn.dataset.type = key;
        btn.innerHTML =
          '<span class="emoji">' + d.emoji + '</span>' +
          '<span class="tname">' + d.name + '</span>' +
          '<span class="cost">💰' + d.cost + '</span>';
        btn.onclick = () => {
          if (this.state.gold < d.cost) { // 买不起：抖一下
            btn.classList.remove('shake'); void btn.offsetWidth; btn.classList.add('shake');
            return;
          }
          TD.uiState.selectedType = TD.uiState.selectedType === key ? null : key;
          this.refreshBar();
        };
        bar.appendChild(btn);
      }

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
        if (!sel || !cell) return;
        if (TD.game.buyTower(this.state, sel, cell.col, cell.row)) {
          if (this.state.gold < cfg.TOWERS[sel].cost) TD.uiState.selectedType = null; // 买不起下一座就自动取消
          this.refreshBar();
        }
      });
      canvas.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        TD.uiState.selectedType = null; this.refreshBar();
      });
      document.addEventListener('keydown', ev => {
        if (ev.key === 'Escape') { TD.uiState.selectedType = null; this.refreshBar(); }
      });

      $('startBtn').onclick = () => TD.game.skipPrep(this.state);
      $('restartBtn').onclick = onRestart;
    },

    refreshBar() {
      if (!this.state) return;
      document.querySelectorAll('.towerCard').forEach(b => {
        const d = cfg.TOWERS[b.dataset.type];
        b.classList.toggle('selected', TD.uiState.selectedType === b.dataset.type);
        b.classList.toggle('disabled', this.state.gold < d.cost);
      });
    },

    sync(s) {
      $('gold').textContent = '💰 ' + Math.floor(s.gold);
      $('lives').textContent = '❤️ ' + (cfg.LEAK_LIMIT - s.leaks);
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
