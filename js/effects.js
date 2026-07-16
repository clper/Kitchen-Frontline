var TD = globalThis.TD = globalThis.TD || {};

(function () {
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];

  const fx = TD.fx = {
    particles: [], tweens: [], shakeT: 0, shakePow: 0,
    reset() { this.particles = []; this.tweens = []; this.shakeT = 0; this.shakePow = 0; },

    spawn(p) { p.age = 0; this.particles.push(p); return p; },
    burst(x, y, preset, n) { for (let i = 0; i < n; i++) this.spawn(TD.fxPresets[preset](x, y)); },
    coinFly(x, y, tx, ty) {
      this.spawn({ x, y, tx, ty, homing: true, life: 0.6, size: 18, type: 'emoji', text: '🪙', fade: false });
    },
    floatText(x, y, text, color) {
      this.spawn({ x, y, vx: 0, vy: -40, life: 0.9, size: 16, type: 'text', text, color: color || '#fff' });
    },

    tween(obj, props, dur, ease, onDone) {
      const from = {};
      for (const k in props) from[k] = obj[k];
      this.tweens.push({ obj, from, to: props, dur, t: 0, ease: ease || fx.easeOutCubic, onDone });
    },
    easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); },
    easeOutBack(t) { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },

    addShake(pow, dur) { this.shakePow = Math.max(this.shakePow, pow); this.shakeT = Math.max(this.shakeT, dur); },
    shakeOffset() {
      if (this.shakeT <= 0) return { x: 0, y: 0 };
      return { x: rnd(-1, 1) * this.shakePow, y: rnd(-1, 1) * this.shakePow };
    },

    update(dt) {
      this.shakeT -= dt;
      if (this.shakeT <= 0) { this.shakeT = 0; this.shakePow = 0; }
      for (const p of this.particles) {
        p.age += dt;
        if (p.homing) {
          const k = Math.min(1, p.age / p.life);
          p.x += (p.tx - p.x) * k * dt * 6;
          p.y += (p.ty - p.y) * k * dt * 6;
        } else {
          if (p.gravity) p.vy += p.gravity * dt;
          if (p.drag) { p.vx *= Math.max(0, 1 - p.drag * dt); p.vy *= Math.max(0, 1 - p.drag * dt); }
          p.x += p.vx * dt; p.y += p.vy * dt;
        }
      }
      this.particles = this.particles.filter(p => p.age < p.life);
      for (const tw of this.tweens) {
        tw.t += dt;
        const k = Math.min(1, tw.t / tw.dur), e = tw.ease(k);
        for (const key in tw.to) tw.obj[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * e;
        if (tw.t >= tw.dur && tw.onDone) { tw.onDone(); tw.onDone = null; }
      }
      this.tweens = this.tweens.filter(tw => tw.t < tw.dur);
    },

    draw(ctx) {
      for (const p of this.particles) {
        const k = 1 - p.age / p.life;
        ctx.save();
        ctx.globalAlpha = p.fade === false ? 1 : Math.max(0, k);
        if (p.glow) ctx.globalCompositeOperation = 'lighter';
        if (p.type === 'text' || p.type === 'emoji') {
          ctx.font = p.size + 'px sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          if (p.color) ctx.fillStyle = p.color;
          ctx.fillText(p.text, p.x, p.y);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.1, p.size * (p.shrink ? k : 1)), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    },
  };

  TD.fxPresets = {
    fire: (x, y) => ({ x: x + rnd(-8, 8), y: y + rnd(-8, 8), vx: rnd(-30, 30), vy: rnd(-90, -30),
      life: rnd(0.4, 0.8), size: rnd(4, 9), color: pick(['#ff6b35', '#f7c531', '#ff3d00']),
      glow: true, shrink: true, drag: 1.5 }),
    smoke: (x, y) => ({ x: x + rnd(-6, 6), y, vx: rnd(-15, 15), vy: rnd(-40, -15),
      life: rnd(0.8, 1.4), size: rnd(6, 12), color: 'rgba(120,110,100,0.35)' }),
    spark: (x, y) => ({ x, y, vx: rnd(-120, 120), vy: rnd(-120, 120),
      life: rnd(0.2, 0.45), size: rnd(2, 4), color: '#fff2ae', glow: true, drag: 3 }),
    goo: (x, y) => ({ x: x + rnd(-10, 10), y: y + rnd(-6, 6), vx: rnd(-10, 10), vy: rnd(-25, -8),
      life: rnd(0.5, 0.9), size: rnd(3, 6), color: 'rgba(245,235,215,0.8)' }),
    confetti: (x, y) => ({ x, y, vx: rnd(-200, 200), vy: rnd(-350, -120), gravity: 500,
      life: rnd(1.2, 2.2), size: rnd(3, 6),
      color: pick(['#e74c3c', '#f1c40f', '#2ecc71', '#3498db', '#9b59b6']) }),
    frost: (x, y) => ({ x: x + rnd(-10, 10), y: y + rnd(-10, 10), vx: rnd(-40, 40), vy: rnd(-60, -10),
      life: rnd(0.4, 0.9), size: rnd(3, 7), color: pick(['#aee6ff', '#e0f7ff', '#7fd8f0']),
      glow: true, shrink: true, drag: 2 }),
  };
})();
