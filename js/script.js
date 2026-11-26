/* SoundBoard — sons sintetizados com Web Audio + áudios do usuário guardados no IndexedDB */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const escapar = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const banco = {
  ler(k, padrao) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? padrao; } catch { return padrao; } },
  salvar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem storage */ } }
};

/* ---------- IndexedDB para os arquivos de áudio ---------- */
const idb = {
  abrir() {
    return this._db ??= new Promise((ok, erro) => {
      const r = indexedDB.open('soundboard', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('audios');
      r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error);
    });
  },
  async op(modo, fn) { const db = await this.abrir(); return new Promise((ok, erro) => { const tx = db.transaction('audios', modo); const r = fn(tx.objectStore('audios')); tx.oncomplete = () => ok(r?.result); tx.onerror = () => erro(tx.error); }); },
  salvar(id, blob) { return this.op('readwrite', (s) => s.put(blob, id)); },
  ler(id) { return this.op('readonly', (s) => s.get(id)); },
  apagar(id) { return this.op('readwrite', (s) => s.delete(id)); }
};

/* ---------- Áudio ---------- */
let ctx, master, analisador;
function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); analisador = ctx.createAnalyser(); analisador.fftSize = 1024;
    master.connect(analisador); analisador.connect(ctx.destination);
    master.gain.value = +$('#master').value / 100;
    desenharOnda();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
const ruido = (dur) => { const b = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
function env(g, t, ataque, pico, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pico, t + ataque); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function osc(tipo, freq, t, dur, destino, pico = 0.5, freqFim) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = tipo; o.frequency.setValueAtTime(freq, t); if (freqFim) o.frequency.exponentialRampToValueAtTime(freqFim, t + dur);
  env(g, t, 0.005, pico, dur); o.connect(g); g.connect(destino); o.start(t); o.stop(t + dur + 0.05); return o;
}
function chiado(t, dur, destino, filtroTipo, freq, pico = 0.5) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = ruido(dur); f.type = filtroTipo; f.frequency.value = freq; env(g, t, 0.002, pico, dur);
  s.connect(f); f.connect(g); g.connect(destino); s.start(t); return s;
}
// cada som pronto retorna a duração em segundos
const SINTS = {
  bumbo: { nome: 'Bumbo', fn: (t, d) => { osc('sine', 150, t, 0.45, d, 1, 40); return 0.5; } },
  caixa: { nome: 'Caixa', fn: (t, d) => { chiado(t, 0.2, d, 'highpass', 1500, 0.6); osc('triangle', 220, t, 0.1, d, 0.4, 120); return 0.25; } },
  chimbal: { nome: 'Chimbal', fn: (t, d) => { chiado(t, 0.08, d, 'highpass', 7000, 0.4); return 0.1; } },
  palmas: { nome: 'Palmas', fn: (t, d) => { [0, 0.012, 0.025].forEach((x) => chiado(t + x, 0.12, d, 'bandpass', 1200, 0.7)); return 0.2; } },
  aplausos: { nome: 'Aplausos', fn: (t, d) => { for (let i = 0; i < 40; i++) chiado(t + Math.random() * 2.2, 0.06, d, 'bandpass', 900 + Math.random() * 1500, 0.25 + Math.random() * 0.3); return 2.4; } },
  tadaa: { nome: 'Ta-dá!', fn: (t, d) => { [[523, 0, 0.15], [659, 0, 0.15], [784, 0.16, 0.9], [1047, 0.16, 0.9]].forEach(([f, x, du]) => osc('sawtooth', f, t + x, du, d, 0.12)); return 1.1; } },
  errou: { nome: 'Errou', fn: (t, d) => { [[392, 0], [370, 0.3], [349, 0.6]].forEach(([f, x]) => osc('triangle', f, t + x, 0.32, d, 0.35)); osc('triangle', 330, t + 0.9, 1, d, 0.35, 300); return 2; } },
  laser: { nome: 'Laser', fn: (t, d) => { osc('square', 1800, t, 0.3, d, 0.2, 120); return 0.35; } },
  moeda: { nome: 'Moeda', fn: (t, d) => { osc('square', 988, t, 0.08, d, 0.18); osc('square', 1319, t + 0.08, 0.4, d, 0.18); return 0.5; } },
  sirene: { nome: 'Sirene', fn: (t, d) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; for (let i = 0; i < 4; i++) { o.frequency.setValueAtTime(600, t + i * 0.5); o.frequency.linearRampToValueAtTime(900, t + i * 0.5 + 0.25); o.frequency.linearRampToValueAtTime(600, t + i * 0.5 + 0.5); } g.gain.value = 0.12; o.connect(g); g.connect(d); o.start(t); o.stop(t + 2); return 2; } },
  campainha: { nome: 'Campainha', fn: (t, d) => { osc('sine', 659, t, 0.6, d, 0.5); osc('sine', 523, t + 0.45, 1, d, 0.5); return 1.5; } },
  explosao: { nome: 'Explosão', fn: (t, d) => { chiado(t, 1.6, d, 'lowpass', 500, 1); osc('sine', 90, t, 0.8, d, 0.8, 30); return 1.6; } }
};

/* ---------- Estado ---------- */
const CORES = ['#c6ff3d', '#ff5c8a', '#4dc4ff', '#ffb02e', '#a78bfa', '#2ee6a6', '#ff6b3d', '#f5f5f5'];
function padroes() {
  return [['Bumbo', 'bumbo', 'Q', 0], ['Caixa', 'caixa', 'W', 0], ['Chimbal', 'chimbal', 'E', 0], ['Palmas', 'palmas', 'R', 1], ['Aplausos', 'aplausos', 'A', 3], ['Ta-dá!', 'tadaa', 'S', 2],
    ['Errou!', 'errou', 'D', 1], ['Laser', 'laser', 'F', 4], ['Moeda', 'moeda', 'Z', 3], ['Sirene', 'sirene', 'X', 6], ['Campainha', 'campainha', 'C', 5], ['Explosão', 'explosao', 'V', 6]]
    .map(([nome, sint, tecla, c], i) => ({ id: i + 1, nome, sint, tecla, cor: CORES[c], vol: 80, loop: false, arquivo: false }));
}
let sons = banco.ler('sb_sons', null) ?? padroes();
const salvar = () => banco.salvar('sb_sons', sons);
const tocando = new Map(); // id -> { parar, fim }
const buffers = new Map(); // id -> AudioBuffer decodificado

/* ---------- Tocar ---------- */
async function tocar(som) {
  audio();
  if (tocando.has(som.id)) { pararSom(som.id); if (som.loop) return; }
  const g = ctx.createGain(); g.gain.value = som.vol / 100; g.connect(master);
  const t = ctx.currentTime + 0.01;
  let dur, fontes = [];
  if (som.arquivo) {
    let buf = buffers.get(som.id);
    if (!buf) {
      const blob = await idb.ler(som.id).catch(() => null);
      if (!blob) { toast('Áudio não encontrado — reenvie o arquivo'); return; }
      try { buf = await ctx.decodeAudioData(await blob.arrayBuffer()); buffers.set(som.id, buf); } catch { toast('Não consegui ler esse áudio'); return; }
    }
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = som.loop; s.connect(g); s.start(t); fontes.push(s);
    dur = buf.duration;
  } else {
    if (som.loop) {
      // repete o som sintetizado agendando novas batidas
      const tocarUma = (quando) => SINTS[som.sint].fn(quando, g);
      dur = tocarUma(t);
      let prox = t + dur;
      const int = setInterval(() => { while (prox < ctx.currentTime + 0.3) { prox += tocarUma(prox); } }, 100);
      fontes.push({ stop: () => { clearInterval(int); g.disconnect(); } });
    } else {
      dur = SINTS[som.sint].fn(t, g);
    }
  }
  const el = document.querySelector(`.pad[data-id="${som.id}"]`);
  const fim = setTimeout(() => { if (!som.loop) pararSom(som.id, true); }, dur * 1000 + 60);
  tocando.set(som.id, { parar: () => { fontes.forEach((f) => { try { f.stop(); } catch { /* já parado */ } }); g.disconnect(); }, fim, inicio: performance.now(), dur });
  el?.classList.add('tocando');
  animarBarras();
}
function pararSom(id, natural = false) {
  const t = tocando.get(id); if (!t) return;
  clearTimeout(t.fim); if (!natural) t.parar(); else setTimeout(() => t.parar(), 50);
  tocando.delete(id);
  document.querySelector(`.pad[data-id="${id}"]`)?.classList.remove('tocando');
  const b = document.querySelector(`.pad[data-id="${id}"] .barra i`); if (b) b.style.width = '0';
}
function pararTudo() { [...tocando.keys()].forEach((id) => pararSom(id)); }
let animando = false;
function animarBarras() {
  if (animando) return; animando = true;
  const passo = () => {
    tocando.forEach((t, id) => {
      const b = document.querySelector(`.pad[data-id="${id}"] .barra i`);
      const s = sons.find((x) => x.id === id);
      if (b) b.style.width = `${s?.loop ? 100 : Math.min(100, ((performance.now() - t.inicio) / (t.dur * 1000)) * 100)}%`;
    });
    $('#led').classList.toggle('on', tocando.size > 0);
    if (tocando.size) requestAnimationFrame(passo); else animando = false;
  };
  requestAnimationFrame(passo);
}
function desenharOnda() {
  const cv = $('#onda'), c = cv.getContext('2d'), dados = new Uint8Array(analisador.fftSize);
  const loop = () => {
    cv.width = cv.clientWidth * devicePixelRatio; cv.height = 60 * devicePixelRatio;
    analisador.getByteTimeDomainData(dados);
    c.clearRect(0, 0, cv.width, cv.height); c.lineWidth = 2 * devicePixelRatio; c.strokeStyle = tocando.size ? '#c6ff3d' : '#2c2c33';
    c.beginPath();
    dados.forEach((v, i) => { const x = (i / dados.length) * cv.width, y = (v / 255) * cv.height; i ? c.lineTo(x, y) : c.moveTo(x, y); });
    c.stroke(); requestAnimationFrame(loop);
  };
  loop();
}

/* ---------- Mesa ---------- */
let editando = false;
function desenhar() {
  $('#mesa').innerHTML = sons.length ? sons.map((s) => `<button class="pad ${tocando.has(s.id) ? 'tocando' : ''}" data-id="${s.id}" style="--c:${s.cor}" aria-label="${escapar(s.nome)}${s.tecla ? `, tecla ${escapar(s.tecla)}` : ''}">
      <span class="pad__nome">${escapar(s.nome)}</span>
      ${s.loop ? '<span class="icone" title="Loop">🔁</span>' : s.arquivo ? '<span class="icone" title="Áudio próprio">🎙️</span>' : ''}
      <span class="pad__rodape">${s.tecla ? `<span class="tecla">${escapar(s.tecla)}</span>` : '<span></span>'}<span class="pad__info">${s.vol}%</span></span>
      <span class="barra"><i></i></span></button>`).join('')
    : '<p class="vazio">Nenhum som ainda. Toque em <b>+ Novo som</b>.</p>';
}
$('#mesa').addEventListener('pointerdown', (e) => {
  const p = e.target.closest('.pad'); if (!p || editando) return;
  e.preventDefault(); tocar(sons.find((s) => s.id === +p.dataset.id));
});
$('#mesa').addEventListener('click', (e) => {
  const p = e.target.closest('.pad'); if (!p) return;
  if (editando) abrir(sons.find((s) => s.id === +p.dataset.id));
  else if (e.detail === 0) tocar(sons.find((s) => s.id === +p.dataset.id)); // Enter/Espaço pelo teclado
});
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.target.matches('input, select, textarea') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); pararTudo(); return; }
  const s = sons.find((x) => x.tecla && x.tecla.toUpperCase() === e.key.toUpperCase());
  if (s) { e.preventDefault(); tocar(s); }
});
$('#parar').addEventListener('click', pararTudo);
$('#master').addEventListener('input', (e) => { $('#master-val').textContent = e.target.value; if (master) master.gain.value = e.target.value / 100; banco.salvar('sb_master', +e.target.value); });
$('#modo-editar').addEventListener('click', (e) => {
  editando = !editando; e.currentTarget.setAttribute('aria-pressed', editando);
  document.body.classList.toggle('editando', editando); if (editando) pararTudo();
  toast(editando ? 'Toque em um botão para editar' : 'Modo tocar');
});

/* ---------- Formulário ---------- */
let atual = null, arquivoNovo = null, corSel = CORES[0];
$('#f-sint').innerHTML = Object.entries(SINTS).map(([id, s]) => `<option value="${id}">${s.nome}</option>`).join('');
$('#f-cores').innerHTML = CORES.map((c) => `<button type="button" style="--c:${c}" data-cor="${c}" aria-label="Cor ${c}" aria-pressed="false"></button>`).join('');
const marcarCor = () => $$('[data-cor]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cor === corSel));
$('#f-cores').addEventListener('click', (e) => { const b = e.target.closest('[data-cor]'); if (b) { corSel = b.dataset.cor; marcarCor(); } });
const fonte = () => document.querySelector('[name=fonte]:checked').value;
const mostrarFonte = () => { $('#f-sint').hidden = fonte() !== 'sint'; $('#f-arq-box').hidden = fonte() !== 'arquivo'; };
$$('[name=fonte]').forEach((r) => r.addEventListener('change', mostrarFonte));
$('#f-vol').addEventListener('input', (e) => { $('#f-vol-val').textContent = e.target.value; });
$('#f-tecla').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });

function abrir(som) {
  atual = som; arquivoNovo = null;
  $('#dlg').returnValue = '';
  $('#dlg-titulo').textContent = som ? 'Editar som' : 'Novo som';
  $('#f-nome').value = som?.nome ?? ''; $('#f-tecla').value = som?.tecla ?? '';
  $('#f-vol').value = som?.vol ?? 80; $('#f-vol-val').textContent = $('#f-vol').value;
  corSel = som?.cor ?? CORES[sons.length % CORES.length]; marcarCor();
  document.querySelector(`[name=fonte][value=${som?.arquivo ? 'arquivo' : 'sint'}]`).checked = true; mostrarFonte();
  $('#f-sint').value = som?.sint ?? 'bumbo'; $('#f-loop').checked = !!som?.loop;
  $('#f-arquivo').value = ''; $('#arq-info').textContent = som?.arquivo ? `Arquivo atual: ${som.nomeArquivo || 'áudio enviado'}` : 'MP3, WAV ou OGG de até 5 MB.';
  const ex = $('#excluir'); ex.hidden = !som; ex.textContent = 'Excluir';
  $('#dlg').showModal();
}
$('#novo').addEventListener('click', () => abrir(null));
$('#f-arquivo').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 5 * 1024 * 1024) { toast('Arquivo maior que 5 MB'); e.target.value = ''; return; }
  arquivoNovo = f; $('#arq-info').textContent = `${f.name} · ${(f.size / 1024).toFixed(0)} KB`;
  if (!$('#f-nome').value) $('#f-nome').value = f.name.replace(/\.[^.]+$/, '').slice(0, 18);
});
$('#ouvir').addEventListener('click', async () => {
  audio();
  const vol = +$('#f-vol').value / 100;
  const g = ctx.createGain(); g.gain.value = vol; g.connect(master);
  if (fonte() === 'sint') { SINTS[$('#f-sint').value].fn(ctx.currentTime + 0.01, g); return; }
  const blob = arquivoNovo || (atual?.arquivo ? await idb.ler(atual.id).catch(() => null) : null);
  if (!blob) { toast('Escolha um arquivo primeiro'); return; }
  try { const buf = await ctx.decodeAudioData(await blob.arrayBuffer()); const s = ctx.createBufferSource(); s.buffer = buf; s.connect(g); s.start(); setTimeout(() => s.stop(), 5000); } catch { toast('Não consegui ler esse áudio'); }
});
$('#form').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'salvar') return;
  const tecla = $('#f-tecla').value;
  const conflito = tecla && sons.find((s) => s.tecla === tecla && s.id !== atual?.id);
  if (conflito) { e.preventDefault(); toast(`A tecla ${tecla} já é do "${conflito.nome}"`); return; }
  if (fonte() === 'arquivo' && !arquivoNovo && !atual?.arquivo) { e.preventDefault(); toast('Escolha um arquivo de áudio'); }
});
$('#dlg').addEventListener('close', async () => {
  if ($('#dlg').returnValue !== 'salvar') return;
  const dados = { nome: $('#f-nome').value.trim(), tecla: $('#f-tecla').value, vol: +$('#f-vol').value, cor: corSel, loop: $('#f-loop').checked, arquivo: fonte() === 'arquivo', sint: $('#f-sint').value };
  const som = atual ?? { id: Date.now() };
  if (atual) pararSom(atual.id);
  if (dados.arquivo && arquivoNovo) {
    try { await idb.salvar(som.id, arquivoNovo); buffers.delete(som.id); dados.nomeArquivo = arquivoNovo.name; } catch { toast('Sem espaço para salvar o áudio'); return; }
  }
  if (!dados.arquivo && atual?.arquivo) { idb.apagar(som.id).catch(() => {}); buffers.delete(som.id); }
  Object.assign(som, dados);
  if (!atual) sons.push(som);
  salvar(); desenhar(); toast(atual ? 'Som atualizado' : 'Som adicionado');
});
$('#excluir').addEventListener('click', (e) => {
  if (e.target.textContent !== 'Confirmar') { e.target.textContent = 'Confirmar'; return; }
  pararSom(atual.id);
  if (atual.arquivo) idb.apagar(atual.id).catch(() => {});
  sons = sons.filter((s) => s.id !== atual.id); salvar(); desenhar(); $('#dlg').close('excluir'); toast('Som excluído');
});

let timerToast;
function toast(msg) { const t = $('#toast'); (document.querySelector('dialog[open]') || document.body).append(t); t.textContent = msg; t.hidden = false; clearTimeout(timerToast); timerToast = setTimeout(() => { t.hidden = true; }, 2400); }

const m = banco.ler('sb_master', 80); $('#master').value = m; $('#master-val').textContent = m;
desenhar();
