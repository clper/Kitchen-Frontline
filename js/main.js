var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const cfg = TD.config;
  let state, last = 0, time = 0, paused = false;

  const RECIPE_INFO = {
    stirfry: { emoji: '🔥', text: '发现新配方：爆炒！油遇辣椒，火力全开！' },
    goo:     { emoji: '🥣', text: '发现新配方：勾芡！面粉加冰，黏住饿货！' },
    cake:    { emoji: '🎂', text: '隐藏配方达成：蛋糕！周围食材士气大振，还会产金币！' },
  };

  function newGame() {
    state = TD.game.create();
    TD._state = state; // 调试入口
    TD.fx.reset();
    TD.ui.setState(state);
    TD.ui.hideOverlay();
    TD.ui.sync(state);
    TD.ui.banner('布置厨房，迎接饿货！');
  }

  function handleEvents(events) {
    const canvas = document.getElementById('game');
    for (const ev of events) {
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
          const info = RECIPE_INFO[ev.recipe];
          TD.ui.toast(info.emoji + ' ' + info.text, ev.recipe === 'cake' ? 'gold' : '');
          if (ev.recipe === 'cake') {
            for (let i = 0; i < 3; i++) TD.fx.burst(canvas.width / 2, canvas.height / 3, 'confetti', 40);
            TD.fx.addShake(4, 0.25);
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
        case 'won':
          TD.fx.burst(canvas.width / 2, canvas.height / 2, 'confetti', 120);
          TD.ui.gameOver(true);
          break;
        case 'lost': TD.ui.gameOver(false); break;
      }
    }
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - last) / 1000 || 0);
    last = ts;
    if (!paused) {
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

  document.addEventListener('visibilitychange', () => { paused = document.hidden; });

  window.addEventListener('load', () => {
    TD.render.init(document.getElementById('game'));
    TD.ui.init(newGame);
    newGame();
    requestAnimationFrame(loop);
  });
})();
