(() => {
  const NAMES = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  // Two octaves plus a top C. Computer keys follow a common two-row layout.
  const KEYMAP = ['z','s','x','d','c','v','g','b','h','n','j','m','q','2','w','3','e','r','5','t','6','y','7','u','i'];
  const piano = document.getElementById('piano');
  const vol = document.getElementById('vol');
  const oct = document.getElementById('oct');
  let ctx, master;
  const active = new Map();

  function audio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = +vol.value; master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  vol.addEventListener('input', () => master && (master.gain.value = +vol.value));
  const tone = () => document.querySelector('input[name=tone]:checked').value;
  const freq = i => 261.63 * Math.pow(2, (i + 12 * +oct.value) / 12);

  function start(i) {
    if (active.has(i)) return;
    const c = audio(), t = c.currentTime, f = freq(i);
    const g = c.createGain(); g.connect(master);
    const oscs = [];
    if (tone() === 'beep') {
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(g); oscs.push(o);
      g.gain.setValueAtTime(0.18, t);
    } else {
      // Additive piano-like tone: a few harmonics with a fast attack and a natural decay.
      [[1,1],[2,.45],[3,.2],[4,.1],[5,.05]].forEach(([h,a]) => {
        const o = c.createOscillator(); o.type = h === 1 ? 'triangle' : 'sine'; o.frequency.value = f * h;
        const hg = c.createGain(); hg.gain.value = a; o.connect(hg).connect(g); oscs.push(o);
      });
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.4); g.gain.exponentialRampToValueAtTime(0.03, t + 2.5);
    }
    oscs.forEach(o => o.start(t));
    active.set(i, { g, oscs });
    keyEl(i)?.classList.add('on');
    record(i, 'on');
  }
  function stop(i) {
    const n = active.get(i); if (!n) return;
    const t = ctx.currentTime;
    n.g.gain.cancelScheduledValues(t); n.g.gain.setValueAtTime(n.g.gain.value, t);
    n.g.gain.exponentialRampToValueAtTime(0.0001, t + (tone() === 'beep' ? 0.05 : 0.35));
    n.oscs.forEach(o => o.stop(t + 0.4));
    active.delete(i); keyEl(i)?.classList.remove('on');
    record(i, 'off');
  }

  // Build keys
  const whites = [];
  for (let i = 0; i < KEYMAP.length; i++) if (!NAMES[i % 12].includes('#')) whites.push(i);
  const keys = [];
  whites.forEach(i => {
    const el = document.createElement('div'); el.className = 'key white'; el.dataset.i = i;
    el.innerHTML = `<span>${NAMES[i % 12]}${4 + Math.floor(i / 12)}<small>${KEYMAP[i].toUpperCase()}</small></span>`;
    piano.appendChild(el); keys[i] = el;
  });
  const w = 100 / whites.length;
  for (let i = 0; i < KEYMAP.length; i++) {
    if (!NAMES[i % 12].includes('#')) continue;
    const left = whites.indexOf(i - 1) + 1;
    const el = document.createElement('div'); el.className = 'key black'; el.dataset.i = i;
    el.style.left = `calc(${left * w}% - 1.8%)`;
    el.innerHTML = `<span><small>${KEYMAP[i].toUpperCase()}</small></span>`;
    piano.appendChild(el); keys[i] = el;
  }
  function keyEl(i) { return keys[i]; }

  const pointers = new Map();
  piano.addEventListener('pointerdown', e => {
    const k = e.target.closest('.key'); if (!k) return;
    piano.setPointerCapture(e.pointerId); pointers.set(e.pointerId, +k.dataset.i); start(+k.dataset.i);
  });
  piano.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const k = document.elementFromPoint(e.clientX, e.clientY)?.closest('.key'); if (!k) return;
    const i = +k.dataset.i, prev = pointers.get(e.pointerId);
    if (i !== prev) { stop(prev); start(i); pointers.set(e.pointerId, i); }
  });
  const up = e => { if (pointers.has(e.pointerId)) { stop(pointers.get(e.pointerId)); pointers.delete(e.pointerId); } };
  piano.addEventListener('pointerup', up); piano.addEventListener('pointercancel', up);

  addEventListener('keydown', e => {
    if (e.repeat || e.metaKey || e.ctrlKey || /INPUT|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'radio' && document.activeElement.type !== 'checkbox') return;
    const i = KEYMAP.indexOf(e.key.toLowerCase()); if (i >= 0) { e.preventDefault(); start(i); }
  });
  addEventListener('keyup', e => { const i = KEYMAP.indexOf(e.key.toLowerCase()); if (i >= 0) stop(i); });
  addEventListener('blur', () => [...active.keys()].forEach(stop));

  document.getElementById('labels').addEventListener('change', e => piano.classList.toggle('hidelabels', !e.target.checked));

  // Recording
  const recBtn = document.getElementById('rec'), playBtn = document.getElementById('play'), clearBtn = document.getElementById('clear'), info = document.getElementById('recInfo');
  let recording = false, t0 = 0, events = [], playing = false;
  function record(i, type) { if (recording && !playing) events.push({ i, type, t: performance.now() - t0 }); }
  recBtn.onclick = () => {
    recording = !recording;
    if (recording) { events = []; t0 = performance.now(); recBtn.textContent = '■ Stop'; info.textContent = 'Recording…'; }
    else { recBtn.textContent = '● Record'; const n = events.filter(e => e.type === 'on').length; info.textContent = n ? `${n} notes recorded` : ''; }
    playBtn.disabled = clearBtn.disabled = recording || !events.length;
  };
  playBtn.onclick = () => {
    if (!events.length) return; playing = true; playBtn.disabled = recBtn.disabled = true;
    events.forEach(e => setTimeout(() => e.type === 'on' ? start(e.i) : stop(e.i), e.t));
    setTimeout(() => { playing = false; playBtn.disabled = recBtn.disabled = false; }, events[events.length - 1].t + 50);
  };
  clearBtn.onclick = () => { events = []; info.textContent = ''; playBtn.disabled = clearBtn.disabled = true; };
})();
