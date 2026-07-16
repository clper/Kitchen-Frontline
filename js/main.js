var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  let state, last = 0, time = 0, paused = false, manualPause = false;

  // 生效暂停 = 手动暂停 或 页面隐藏；手动暂停切回标签页也不自动恢复
  function applyPause() {
    paused = manualPause || document.hidden;
    document.getElementById('pauseBtn').textContent = manualPause ? '▶ 继续' : '⏸ 暂停';
    document.getElementById('pauseMask').classList.toggle('hidden', !manualPause);
  }
  function togglePause() {
    if (state && state.phase === 'DRAFT') return;   // 抽卡中仿真本就冻结，暂停徒增"卡死"假象
    if (TD.uiState.codexOpen) return;               // 图鉴打开时同理
    manualPause = !manualPause; applyPause();
  }

  function newGame() {
    state = TD.game.create();
    TD._state = state; // 调试入口
    TD.fx.reset();
    TD.ui.setState(state);
    TD.ui.hideOverlay();
    manualPause = false;
    applyPause();
    TD.ui.sync(state);
    TD.ui.banner('布置厨房，迎接饿货！');
    TD.tutorial.start(state);
  }

  // 事件 → 音效名（特殊分支在 playFor 里处理）
  const EVENT_SOUND = {
    place: 'place', sell: 'sell', cakeGold: 'coin', income: 'coin',
    flame: 'flame', freeze: 'freeze', volley: 'volley', pizza: 'pizza',
    knock: 'knock', decoy: 'decoy', leak: 'leak', heal: 'heal',
    draft: 'draft', wavestart: 'wavestart', won: 'won', lost: 'lost', summon: 'summon',
  };
  function playFor(ev) {
    if (ev.type === 'kill') { TD.audio.play('kill'); TD.audio.play('coin'); return; }
    if (ev.type === 'hotpot') { TD.audio.play(ev.mode === 'ice' ? 'hotpotIce' : 'hotpotFire'); return; }
    if (ev.type === 'discover') { TD.audio.play(ev.legend ? 'legendMoment' : ev.hidden ? 'hiddenDiscover' : 'discover'); return; }
    if (ev.type === 'pick') {
      if (ev.skipped) { TD.audio.play('coin'); return; }
      TD.audio.play(ev.card.rarity === 'legend' ? 'legendMoment' : ev.card.rarity === 'rare' ? 'rarePick' : 'pick');
      return;
    }
    if (EVENT_SOUND[ev.type]) TD.audio.play(EVENT_SOUND[ev.type]);
  }

  function handleEvents(events) {
    TD.codex.consume(events);
    const canvas = document.getElementById('game');
    for (const ev of events) {
      TD.tutorial.onEvent(ev, state);
      playFor(ev);
      switch (ev.type) {
        case 'place': {
          const t = ev.tower;
          t.spawnScale = 0;
          TD.fx.tween(t, { spawnScale: 1 }, 0.35, TD.fx.easeOutBack);
          const c = TD.grid.center(t.col, t.row);
          TD.fx.burst(c.x, c.y, 'spark', 8);
          break;
        }
        case 'discover': {
          const text = ev.hidden
            ? `${ev.emoji} 隐藏配方达成：${ev.name}！`
            : `${ev.emoji} 发现新配方：${ev.name}！`;
          TD.ui.toast(text, ev.hidden ? 'gold' : '');
          if (ev.hidden) {
            const n = ev.legend ? 6 : 3;
            for (let i = 0; i < n; i++) TD.fx.burst(canvas.width / 2, canvas.height / 3, 'confetti', 40);
            TD.fx.addShake(ev.legend ? 7 : 4, 0.3);
          }
          break;
        }
        case 'flame': {
          // 从油塔到落点的火舌 + 落点爆燃
          const steps = 8;
          for (let i = 0; i < steps; i++) {
            const k = i / steps;
            TD.fx.burst(ev.x + (ev.tx - ev.x) * k, ev.y + (ev.ty - ev.y) * k, 'fire', 3);
          }
          TD.fx.burst(ev.tx, ev.ty, 'fire', 26);
          TD.fx.burst(ev.tx, ev.ty, 'smoke', 8);
          TD.fx.addShake(3, 0.18);
          break;
        }
        case 'hit': TD.fx.burst(ev.x, ev.y, 'spark', 5); break;
        case 'kill': {
          TD.fx.burst(ev.x, ev.y, 'spark', 10);
          // 死亡缩小消失：用一个上飘的 emoji 粒子表现
          TD.fx.spawn({ x: ev.x, y: ev.y, vx: 0, vy: -50, life: 0.4, size: 26,
            type: 'emoji', text: cfg.ENEMIES[ev.enemyType].emoji });
          TD.fx.floatText(ev.x, ev.y - 14, '+' + ev.gold, '#ffd54a');
          TD.fx.coinFly(ev.x, ev.y, 40, 10);
          TD.ui.goldPop();
          break;
        }
        case 'cakeGold': TD.fx.floatText(ev.x, ev.y - 20, '🎂 +' + ev.amount, '#ffd54a'); break;
        case 'leak': TD.fx.addShake(5, 0.2); break;
        case 'wavestart': TD.ui.banner('第 ' + ev.n + ' / ' + ev.total + ' 波 开饭！'); break;
        case 'prep': TD.ui.banner('这波守住了！布置一下厨房吧'); break;
        case 'draft': TD.ui.showDraft(ev.options); break;
        case 'pick': {
          TD.ui.hideDraft();
          TD.ui.rebuildBar();
          if (ev.skipped) TD.ui.toast('🃏 跳过，+' + ev.gold + ' 💰');
          else TD.ui.toast((ev.card.rarity === 'legend' ? '✨ 传说！' : '🃏 ') + '获得：' + ev.card.emoji + ' ' + ev.card.name,
                           ev.card.rarity === 'legend' ? 'gold' : '');
          if (ev.card && ev.card.rarity === 'legend') {
            const cv = document.getElementById('game');
            for (let i = 0; i < 3; i++) TD.fx.burst(cv.width / 2, cv.height / 3, 'confetti', 40);
          }
          break;
        }
        case 'won':
          TD.fx.burst(canvas.width / 2, canvas.height / 2, 'confetti', 120);
          TD.ui.gameOver(true);
          break;
        case 'lost': TD.ui.gameOver(false); break;
        case 'volley':
          for (const t of ev.targets) TD.fx.burst(t.x, t.y, 'spark', 6);
          break;
        case 'freeze':
          TD.fx.burst(ev.x, ev.y, 'frost', 24);
          TD.fx.floatText(ev.x, ev.y - 20, '冻住了！', '#aee6ff');
          break;
        case 'pizza':
          for (const t of ev.targets) {
            TD.fx.burst(t.x, t.y, 'fire', 10);
            TD.fx.spawn({ x: t.x, y: t.y - 10, vx: 0, vy: -30, life: 0.6, size: 22, type: 'emoji', text: '🍕' });
          }
          TD.fx.addShake(3, 0.15);
          break;
        case 'hotpot': {
          const preset = ev.mode === 'ice' ? 'frost' : 'fire';
          const wps = TD.game && state ? state.waypoints : [];
          for (let i = 1; i < wps.length - 1; i += 3) TD.fx.burst(wps[i].x, wps[i].y, preset, 6);
          TD.fx.addShake(5, 0.25);
          break;
        }
        case 'knock': TD.fx.burst(ev.x, ev.y, 'smoke', 10); break;
        case 'decoy': TD.fx.floatText(ev.x, ev.y - 16, '好吃！', '#f78fb3'); break;
        case 'split': TD.fx.burst(ev.x, ev.y, 'spark', 12); break;
        case 'summon':
          TD.fx.burst(ev.x, ev.y, 'smoke', 20);
          TD.ui.toast('🫅 暴食之王召唤了帮手！');
          break;
        case 'sell':
          TD.fx.burst(ev.x, ev.y, 'smoke', 12);
          TD.fx.floatText(ev.x, ev.y - 16, '+' + ev.refund, '#ffd54a');
          TD.fx.coinFly(ev.x, ev.y, 40, 10);
          TD.ui.goldPop();
          break;
        case 'income': TD.fx.floatText(ev.x, ev.y - 18, '🍚 +' + ev.amount, '#a9dfbf'); break;
        case 'heal': TD.fx.floatText(384, 60, '🥛 +' + ev.amount + ' ❤️', '#ff8f8f'); TD.ui.goldPop(); break;
      }
    }
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0);
    last = ts;
    if (!paused && !TD.uiState.codexOpen) {
      time += dt;
      const events = TD.game.update(state, dt);
      handleEvents(events);
      state.events = [];
      TD.fx.update(dt);
      TD.render.draw(state, time);
      TD.ui.sync(state);
    }
    requestAnimationFrame(loop);
  }

  document.addEventListener('visibilitychange', applyPause);

  window.addEventListener('load', () => {
    TD.render.init(document.getElementById('game'));
    TD.ui.init(newGame);
    const pb = document.getElementById('pauseBtn');
    pb.onclick = () => { togglePause(); pb.blur(); };   // blur 防止空格键重复触发按钮
    document.addEventListener('keydown', ev => {
      if (ev.code === 'Space') { ev.preventDefault(); togglePause(); }
    });
    // 音效：静音按钮 + 首次用户手势初始化 AudioContext（浏览器自动播放策略）
    const mb = document.getElementById('muteBtn');
    mb.onclick = () => { TD.audio.init(); TD.audio.toggleMute(); mb.blur(); };
    TD.audio.updateBtn();
    document.addEventListener('pointerdown', () => TD.audio.init(), { once: true });
    document.addEventListener('keydown', () => TD.audio.init(), { once: true });
    newGame();
    requestAnimationFrame(loop);
  });
})();
