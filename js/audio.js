var TD = globalThis.TD = globalThis.TD || {};

// 程序化合成音效（Web Audio API，零音频文件）。表现层模块，不进 Node 测试。
(function () {
  let ctx = null;
  const last = {};   // 同名音效节流时间戳

  function now() { return ctx.currentTime; }

  // 单振荡器 + 音量包络；opts: {freq, to?, type?, dur?, vol?, at?}
  function tone(opts) {
    const t0 = now() + (opts.at || 0);
    const dur = opts.dur || 0.1;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type || 'square';
    osc.frequency.setValueAtTime(opts.freq, t0);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(opts.vol || 0.2, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  // 白噪声（滋啦/翻牌/闷响）；opts: {dur?, vol?, at?, filter?}
  function noise(opts) {
    const t0 = now() + (opts.at || 0);
    const dur = opts.dur || 0.15;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.setValueAtTime(opts.vol || 0.15, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = src;
    if (opts.filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = opts.filter;
      src.connect(f);
      node = f;
    }
    node.connect(g).connect(ctx.destination);
    src.start(t0);
  }

  const arp = (freqs, step, dur, type, vol) =>
    freqs.forEach((f, i) => tone({ freq: f, type: type || 'square', dur: dur || 0.12, vol: vol || 0.18, at: i * step }));

  // 音效库
  const BANK = {
    place:  () => tone({ freq: 320, to: 180, type: 'sine', dur: 0.09, vol: 0.25 }),
    sell:   () => tone({ freq: 520, to: 260, type: 'square', dur: 0.12, vol: 0.15 }),
    kill:   () => noise({ dur: 0.08, vol: 0.12, filter: 400 }),
    coin:   () => { tone({ freq: 1318, type: 'square', dur: 0.06, vol: 0.1 });
                    tone({ freq: 1760, type: 'square', dur: 0.08, vol: 0.08, at: 0.05 }); },
    flame:  () => { noise({ dur: 0.25, vol: 0.18, filter: 900 });
                    tone({ freq: 200, to: 90, type: 'sawtooth', dur: 0.2, vol: 0.12 }); },
    freeze: () => { tone({ freq: 1400, to: 900, type: 'triangle', dur: 0.07, vol: 0.2 });
                    tone({ freq: 1900, type: 'triangle', dur: 0.05, vol: 0.12, at: 0.05 }); },
    volley: () => tone({ freq: 700, to: 500, type: 'square', dur: 0.05, vol: 0.08 }),
    pizza:  () => arp([988, 784], 0.09, 0.1, 'triangle', 0.2),
    hotpotIce:  () => arp([880, 660, 440], 0.07, 0.1, 'triangle', 0.18),
    hotpotFire: () => { arp([440, 660, 880], 0.07, 0.1, 'sawtooth', 0.15);
                        noise({ dur: 0.3, vol: 0.1, filter: 800 }); },
    knock:  () => tone({ freq: 150, to: 80, type: 'sine', dur: 0.12, vol: 0.25 }),
    decoy:  () => tone({ freq: 600, to: 900, type: 'sine', dur: 0.08, vol: 0.1 }),
    leak:   () => tone({ freq: 130, to: 70, type: 'sawtooth', dur: 0.35, vol: 0.22 }),
    heal:   () => arp([523, 659], 0.08, 0.15, 'sine', 0.15),
    discover:       () => arp([523, 659, 784], 0.08, 0.12, 'square', 0.16),
    hiddenDiscover: () => arp([523, 659, 784, 1047], 0.09, 0.15, 'square', 0.18),
    legendMoment:   () => arp([523, 659, 784, 1047, 1319], 0.1, 0.2, 'triangle', 0.2),
    draft:  () => { noise({ dur: 0.1, vol: 0.1, filter: 2000 });
                    noise({ dur: 0.1, vol: 0.1, filter: 2000, at: 0.12 });
                    noise({ dur: 0.1, vol: 0.1, filter: 2000, at: 0.24 }); },
    pick:     () => { tone({ freq: 660, type: 'square', dur: 0.07, vol: 0.15 });
                      tone({ freq: 880, type: 'square', dur: 0.09, vol: 0.15, at: 0.06 }); },
    rarePick: () => arp([659, 880, 1109], 0.07, 0.1, 'square', 0.16),
    wavestart:() => arp([392, 523], 0.1, 0.12, 'square', 0.18),
    won:    () => arp([523, 659, 784, 1047], 0.14, 0.3, 'triangle', 0.22),
    lost:   () => arp([392, 330, 262], 0.18, 0.35, 'sawtooth', 0.15),
    summon: () => tone({ freq: 220, to: 440, type: 'sawtooth', dur: 0.25, vol: 0.15 }),
  };

  TD.audio = {
    muted: false,
    // 首次用户手势时调用（浏览器自动播放策略要求）；可重复调用
    init() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    },
    play(name) {
      if (!ctx || this.muted || !BANK[name]) return;
      const t = performance.now();
      if (last[name] && t - last[name] < 60) return;   // 同名 60ms 节流防刷屏
      last[name] = t;
      try { BANK[name](); } catch (e) { /* 音效失败不影响游戏 */ }
    },
    toggleMute() {
      this.muted = !this.muted;
      try { localStorage.setItem('kf_muted', this.muted ? '1' : '0'); } catch (e) {}
      this.updateBtn();
    },
    updateBtn() {
      const b = document.getElementById('muteBtn');
      if (b) b.textContent = this.muted ? '🔇' : '🔊';
    },
  };

  // 静音偏好在加载时恢复（隐私模式下 localStorage 不可用则保持默认）
  try { TD.audio.muted = localStorage.getItem('kf_muted') === '1'; } catch (e) {}
})();
