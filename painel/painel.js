/* Louvor ICVJ · painel web dos líderes
   Mesmo banco (Supabase) e mesma conta do app. Feito para computador: grade de escalas do mês,
   cadastro e importação de músicas, avisos e equipe. Sem build. */
(function () {
  'use strict';

  /* ---------------- Constantes (iguais às do app) ---------------- */
  const ROLES = [
    { key: 'ministro', label: 'Ministro(a)', skill: 'ministro' },
    { key: 'bv1', label: 'Backing vocal 1', skill: 'vocal' },
    { key: 'bv2', label: 'Backing vocal 2', skill: 'vocal' },
    { key: 'violao', label: 'Violão', skill: 'violao' },
    { key: 'guitarra', label: 'Guitarra', skill: 'guitarra' },
    { key: 'teclado', label: 'Teclado', skill: 'teclado' },
    { key: 'baixo', label: 'Baixo', skill: 'baixo' },
    { key: 'bateria', label: 'Bateria', skill: 'bateria' },
    { key: 'som', label: 'Som e mídia', skill: 'som' },
    { key: 'projecao', label: 'Projeção', skill: 'projecao' },
  ];
  const SKILLS = [['ministro', 'Ministro(a)'], ['vocal', 'Vocal'], ['violao', 'Violão'], ['guitarra', 'Guitarra'], ['teclado', 'Teclado'], ['baixo', 'Baixo'], ['bateria', 'Bateria'], ['som', 'Som e mídia'], ['projecao', 'Projeção']];
  const CULTOS = ['Culto de Adoração', 'Culto da Libertação', 'Reunião de Oração', 'Reunião HOPE', 'Santa Ceia', 'Evento especial'];
  const BASE_CATS = ['Adoração', 'Celebração', 'Santa Ceia'];
  const STATUS = { confirmado: 'Confirmou', pendente: 'Aguardando', indisponivel: 'Não pode', troca: 'Pediu troca' };

  const CFG = window.LOUVOR_CONFIG;
  const sb = window.supabase.createClient(CFG.url, CFG.key);
  const $root = document.getElementById('root');
  const $modal = document.getElementById('pn-camada');

  let session = null;
  let S = null;            // espelho do banco
  let isLeader = false;   // administrador
  let canSched = false;   // administrador ou quem pode montar escala
  let inviteCode = null;
  let month = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
  let songQ = '', songCat = '', songFlt = '', songSort = 'title';
  let dirty = false;      // chegou mudança enquanto a pessoa editava algo

  /* ---------------- Datas ---------------- */
  const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const WDL = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const MO = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const MOL = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayISO = () => iso(new Date());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const fmtShort = (s) => { const d = parse(s); return `${WD[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
  const fmtLong = (s) => { const d = parse(s); return `${WDL[d.getDay()]}, ${d.getDate()} de ${MOL[d.getMonth()].toLowerCase()}`; };
  const hm = (t) => (t || '').slice(0, 5);
  const ago = (ts) => {
    const h = Math.floor((Date.now() - ts) / 3600e3);
    if (h < 1) return 'agora';
    if (h < 24) return `há ${h} h`;
    const d = Math.floor(h / 24); return `há ${d} dia${d > 1 ? 's' : ''}`;
  };

  /* ---------------- Cifras (mesmas regras do app) ---------------- */
  const SH = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const FLAT_KEYS = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'];
  const noteIdx = (n) => { const i = SH.indexOf(n); return i >= 0 ? i : FL.indexOf(n); };
  const shift = (n, st, flat) => { const i = noteIdx(n); return i < 0 ? n : (flat ? FL : SH)[(i + st + 120) % 12]; };
  const CHORD = /^([A-G][#b]?)((?:m|maj|min|dim|aug|sus|add|[0-9]|\+|-|°|º|\(|\)|M|[#b/](?=[0-9]))*)(?:\/([A-G][#b]?))?$/;
  const isChord = (tok) => CHORD.test(tok);
  const trChord = (c, st, flat) => c.replace(CHORD, (m, r, q, b) => shift(r, st, flat) + q + (b ? '/' + shift(b, st, flat) : ''));
  const semis = (from, to) => (noteIdx(to) - noteIdx(from) + 12) % 12;
  const ALL_KEYS = SH.map((k, i) => (FLAT_KEYS.includes(FL[i]) ? FL[i] : k));
  const normKey = (k) => {
    if (!k) return null;
    const m = String(k).trim().match(/^([A-Ga-g])([#b♯♭]?)(m?)/);
    if (!m) return null;
    const n = m[1].toUpperCase() + m[2].replace('♯', '#').replace('♭', 'b');
    const i = noteIdx(n);
    return i < 0 ? null : ALL_KEYS[i];
  };

  /* ---------------- Cifra Club ---------------- */
  // O Cifra Club não tem API: guardamos só o link da página da música e abrimos lá, já no tom pedido.
  // O site aceita #key=N no endereço, com N = tom contado em semitons a partir de Lá (A=0, Bb=1 … G#=11). Testado em dez/2026.
  const ccClean = (u) => {
    try {
      const x = new URL(String(u || '').trim());
      if (!/^https?:$/.test(x.protocol) || !/(^|\.)cifraclub\.com(\.br)?$/i.test(x.hostname) || x.pathname.length < 3) return null;
      return 'https://' + x.hostname.replace(/^m\./, 'www.') + x.pathname;
    } catch (e) { return null; }
  };
  const ccLink = (url, key) => {
    const base = ccClean(url); if (!base) return '';
    const r = String(key || '').match(/^([A-G][#b]?)/); const i = r ? noteIdx(r[1]) : -1;
    return i < 0 ? base : base + '#key=' + ((i - 9 + 12) % 12);
  };
  const ccSearch = (title) => 'https://www.cifraclub.com.br/?q=' + encodeURIComponent(title);
  function transposeLine(line, st, flat) {
    let out = '';
    line.replace(/\S+/g, (tok, pos) => {
      const c = trChord(tok, st, flat);
      const at = Math.max(pos, out.length ? out.length + 1 : 0);
      out = out.padEnd(at, ' ') + c;
      return tok;
    });
    return out;
  }
  function renderChart(chart, fromKey, toKey) {
    const st = semis(fromKey, toKey);
    const flat = FLAT_KEYS.includes(toKey);
    return String(chart || '').split('\n').map((raw) => {
      const line = raw.replace(/\s+$/, '');
      const sec = line.match(/^\[(.+)\]$/);
      if (sec) return `<div class="sect">${esc(sec[1])}</div>`;
      const intro = line.match(/^(Intro|Final|Solo|Interlúdio):\s*(.*)$/i);
      if (intro) return `<div class="intro">${esc(intro[1])}:  ${esc(intro[2].split(/\s+/).map((c) => trChord(c, st, flat)).join('  '))}</div>`;
      const toks = line.trim().split(/\s+/).filter(Boolean);
      if (toks.length && toks.every(isChord)) return `<div class="ch">${esc(transposeLine(line, st, flat))}</div>`;
      return `<div>${esc(line) || '&nbsp;'}</div>`;
    }).join('');
  }
  function cleanChart(text) {
    let key = null;
    const out = [];
    const SECT = /^(intro|introdução|verso|estrofe|primeira parte|segunda parte|terceira parte|pré[- ]?refrão|refrão|coro|ponte|final|solo|interlúdio|tag|outro)(\s*\d+)?\s*:?$/i;
    String(text).replace(/\r\n?/g, '\n').replace(/[\u200b\u200c\u200d\ufeff]/g, '').replace(/\t/g, '    ').replace(/ /g, ' ').split('\n').forEach((raw) => {
      const line = raw.replace(/\s+$/, '');
      const t = line.trim();
      const tom = t.match(/^tom:\s*([A-G][#b]?)/i);
      if (tom) { key = tom[1][0].toUpperCase() + tom[1].slice(1); return; }
      if (/^\{[^}]*\}$/.test(t) || /^\[tab\b/i.test(t)) return;
      if (/^(capotraste|afinação|composição|cifra:|tablatura|exibir|cifra club|letras\.mus|\d+ exibições)/i.test(t)) return;
      if (/^[eBGDAE]?\|?[-\d|hpb/\\~x ]{8,}\|?$/.test(t) && /-{4,}/.test(t)) return;
      const introB = t.match(/^\[(intro|final|solo|interlúdio)\]\s*(.+)$/i);
      if (introB && introB[2].split(/\s+/).every(isChord)) { out.push(introB[1][0].toUpperCase() + introB[1].slice(1).toLowerCase() + ': ' + introB[2].trim().replace(/\s+/g, ' ')); return; }
      const sec = t.match(SECT);
      if (sec && !/^\[/.test(t)) { const n = t.replace(/:$/, '').trim().toLowerCase(); out.push('[' + n[0].toUpperCase() + n.slice(1) + ']'); return; }
      if (/\[[A-G][^\]]*\]/.test(line) && !/^\[[^\]]+\]$/.test(t)) {
        let chords = '', lyric = '';
        line.split(/(\[[^\]]+\])/).forEach((part) => {
          const m = part.match(/^\[([^\]]+)\]$/);
          if (m && isChord(m[1])) { if (chords.length > lyric.length) lyric = lyric.padEnd(chords.length + 1); chords = chords.padEnd(lyric.length) + m[1] + ' '; }
          else lyric += part;
        });
        out.push(chords.replace(/\s+$/, ''), lyric.replace(/\s+$/, ''));
        return;
      }
      out.push(line);
    });
    const chart = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    let guess = false;
    if (!key) {
      const first = chart.split('\n').map((l) => l.replace(/^(intro|final|solo|interlúdio):/i, '').trim().split(/\s+/)).find((tk) => tk[0] && tk.every(isChord));
      const m = first && first[0].match(/^([A-G][#b]?)/);
      if (m) { key = m[1]; guess = true; }
    }
    return { chart, guess, key: normKey(key) };
  }

  /* ---------------- Utilidades ---------------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const P = {
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    mega: '<path d="M3 10v4a1 1 0 0 0 1 1h3l8 5V4L7 9H4a1 1 0 0 0-1 1z"/><path d="M19 9a4 4 0 0 1 0 6"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>',
    left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', check: '<path d="M20 6 9 17l-5-5"/>', play: '<path d="M7 5v14l11-7z"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M2 12s3.6-7 10-7c2 0 3.8.7 5.3 1.7M22 12s-3.6 7-10 7c-2 0-3.8-.7-5.3-1.7"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    upload: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    wand: '<path d="m15 4 5 5L9 20l-5-5z"/><path d="M14 3v2M19 8h2M5 3l1 2M3 7l2 1"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
    out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  };
  const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, 3200);
  }
  function errMsg(e) {
    const m = (e && (e.message || e.error_description || e.error)) || String(e);
    if (/fetch|network|Failed to/i.test(m) || !navigator.onLine) return 'Sem conexão com a internet. Tente de novo.';
    if (/row-level security|permission/i.test(m)) return 'Você não tem permissão para isso.';
    if (/Invalid login/i.test(m)) return 'E-mail ou senha incorretos.';
    return m;
  }
  const must = (p) => Promise.resolve(p).then((r) => { if (r && r.error) throw r.error; return r; });
  async function act(fn, okMsg) {
    try { await fn(); if (okMsg) toast(okMsg); await reload(); return true; } catch (e) { toast(errMsg(e)); return false; }
  }
  const notify = (action, body) => { try { sb.functions.invoke('notificar', { body: Object.assign({ action }, body || {}) }).catch(() => {}); } catch (e) { /* sem push */ } };
  async function callConta(body) {
    const { data, error } = await sb.functions.invoke('conta', { body });
    if (error) {
      let m = error.message;
      try { const j = await error.context.json(); m = j.error || m; } catch (e) { /* mantém */ }
      throw new Error(m);
    }
    return data;
  }
  function copyText(txt, okMsg) {
    const fallback = () => {
      const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove(); toast(ok ? okMsg : 'Não consegui copiar. Selecione o texto e copie.');
    };
    try { navigator.clipboard.writeText(txt).then(() => toast(okMsg), fallback); } catch (e) { fallback(); }
  }

  /* ---------------- Dados ---------------- */
  async function fetchAll() {
    const q = (p) => p.then((r) => { if (r.error) throw r.error; return r.data; });
    const since = addDays(todayISO(), -120);
    const [members, songs, events, asg, unav, notices, reps, pastAll] = await Promise.all([
      q(sb.from('members').select('*').order('name')),
      q(sb.from('songs').select('*')),
      q(sb.from('events').select('*').gte('date', since).order('date')),
      q(sb.from('assignments').select('*')),
      q(sb.from('unavailability').select('*').gte('to_date', since)),
      q(sb.from('notices').select('*').order('created_at', { ascending: false }).limit(100)),
      q(sb.from('repertoire').select('*')),
      q(sb.from('events').select('date, setlist').lt('date', todayISO())),
    ]);
    const evs = events.map((e) => {
      const team = {};
      ROLES.forEach((r) => { team[r.key] = { pid: null, status: 'pendente' }; });
      asg.filter((a) => a.event_id === e.id).forEach((a) => { if (team[a.role_key]) team[a.role_key] = { pid: a.member_id, status: a.status }; });
      return { id: e.id, title: e.title, date: e.date, time: hm(e.time), rDate: e.rehearsal_date, rTime: hm(e.rehearsal_time), published: !!e.published, setlist: Array.isArray(e.setlist) ? e.setlist : [], team };
    }).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    S = {
      people: members.map((m) => ({ sched: !!m.can_schedule, id: m.id, name: m.name, ini: m.ini, photo: m.avatar_url || '', skills: m.skills || [], fem: m.fem, leader: !!m.is_leader })),
      songs: songs.map((s) => ({ id: s.id, title: s.title, cat: s.cat || '', bpm: s.bpm, key: s.key || 'C', sig: s.sig || '4/4', chart: s.chart || '', media: s.media_url || '', cc: s.cifraclub_url || '' })),
      // a coluna songs.cifraclub_url vem da atualização supabase/migrations/20261216_cifraclub.sql
      ccReady: !songs.length || 'cifraclub_url' in songs[0],
      events: evs,
      unavail: unav.map((u) => ({ id: u.id, pid: u.member_id, from: u.from_date, to: u.to_date, reason: u.reason || '' })),
      notices: notices.map((n) => ({ id: n.id, text: n.text, author: n.author_name || 'Líder do louvor', at: Date.parse(n.created_at) })),
      rep: reps.map((r) => ({ pid: r.member_id, songId: r.song_id, key: r.key })),
    };
    // quantas vezes cada música foi tocada (todos os cultos que já aconteceram)
    S.plays = {};
    pastAll.forEach((e) => {
      const seen = new Set();
      (Array.isArray(e.setlist) ? e.setlist : []).forEach((x) => { if (!x || seen.has(x.songId)) return; seen.add(x.songId); const p = S.plays[x.songId] || (S.plays[x.songId] = { n: 0, last: '' }); p.n++; if (e.date > p.last) p.last = e.date; });
    });
    const meRow = S.people.find((p) => p.id === session.user.id);
    isLeader = !!(meRow && meRow.leader);
    canSched = !!(meRow && (meRow.leader || meRow.sched));
  }
  async function reload() {
    try { await fetchAll(); } catch (e) { toast(errMsg(e)); return; }
    if (busy()) { dirty = true; return; }
    render();
  }
  // Não redesenha a página enquanto a pessoa digita ou está com uma janela aberta
  const busy = () => !!$modal.firstChild || (document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName) && $root.contains(document.activeElement));

  const person = (id) => S.people.find((p) => p.id === id);
  const song = (id) => S.songs.find((s) => s.id === id);
  const event = (id) => S.events.find((e) => e.id === id);
  const me = () => person(session.user.id);
  const first = (p) => (p ? p.name.split(' ')[0] : '—');
  const initials = (p) => p.ini || p.name.split(' ').filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const avatar = (p) => (p.photo ? `<img class="avatar" src="${esc(p.photo)}" alt="">` : `<span class="avatar">${esc(initials(p))}</span>`);
  const roleDef = (k) => ROLES.find((r) => r.key === k);
  const unavailOf = (pid, date) => S.unavail.find((u) => u.pid === pid && u.from <= date && date <= u.to);
  const monthCount = (pid, date) => { const ym = date.slice(0, 7); return S.events.filter((e) => e.date.slice(0, 7) === ym && Object.values(e.team).some((t) => t.pid === pid)).length; };
  const filled = (e) => ROLES.filter((r) => e.team[r.key].pid).length;
  const upcoming = () => S.events.filter((e) => e.date >= todayISO());
  const cats = () => Array.from(new Set([...BASE_CATS, ...S.songs.map((s) => s.cat).filter(Boolean)]));
  const playCount = (songId) => (S.plays[songId] || { n: 0 }).n;
  function lastPlayed(songId) {
    if (S.plays[songId] && S.plays[songId].last) return S.plays[songId].last;
    const past = S.events.filter((e) => e.date < todayISO() && e.setlist.some((x) => x.songId === songId)).map((e) => e.date).sort();
    return past.length ? past[past.length - 1] : null;
  }
  function stats(e) {
    const t = Object.values(e.team).filter((x) => x.pid);
    return { n: t.length, ok: t.filter((x) => x.status === 'confirmado').length, pend: t.filter((x) => x.status === 'pendente').length, bad: t.filter((x) => x.status === 'indisponivel' || x.status === 'troca').length };
  }

  /* ---------------- Rotas ---------------- */
  const NAV = [
    ['#/', 'home', 'Visão geral'],
    ['#/escalas', 'cal', 'Escalas'],
    ['#/musicas', 'music', 'Músicas'],
    ['#/avisos', 'mega', 'Avisos'],
    ['#/equipe', 'users', 'Equipe'],
  ];
  function render() {
    dirty = false;
    if (!session) { renderLogin(); return; }
    if (!S) return;
    if (!canSched) {
      $root.innerHTML = `<div class="login"><form onsubmit="return false"><div class="brand"><img src="../icons/logo.png" alt=""><div><h1>Painel do louvor</h1></div></div>
        <p>Olá, ${esc(first(me()))}. O painel é para o administrador e para quem monta escala. Peça ao administrador para liberar “Pode montar escala” para você em Equipe, ou use o app normalmente.</p>
        <a class="btn primary" href="../">Abrir o app</a><button type="button" class="btn" data-act="logout">Sair</button></form></div>`;
      return;
    }
    if (/^#\/cifraclub\//.test(location.hash)) { receiveCc(); return; }
    const h = location.hash || '#/';
    const [, sec, id] = h.split('/');
    let body;
    if (sec === 'escalas') body = viewEscalas();
    else if (sec === 'escala' && id) body = viewEscala(id);
    else if (sec === 'musicas') body = viewMusicas();
    else if (sec === 'avisos' && isLeader) body = viewAvisos();
    else if (sec === 'equipe' && isLeader) body = viewEquipe();
    else body = viewHome();
    const cur = sec === 'escala' ? '#/escalas' : '#/' + (sec || '');
    const counts = { '#/escalas': upcoming().length, '#/musicas': S.songs.length, '#/equipe': S.people.length };
    const m = me();
    const scrollY = window.scrollY;
    const keep = sec === render.lastSec;
    render.lastSec = sec;
    $root.innerHTML = `<div class="shell">
      <aside class="side">
        <div class="brand"><img src="../icons/logo.png" alt=""><div><b>Louvor ICVJ</b><span>Painel do ministério</span></div></div>
        ${NAV.filter(([href]) => isLeader || (href !== '#/avisos' && href !== '#/equipe')).map(([href, icn, label]) => `<a class="nav ${cur === href ? 'on' : ''}" href="${href}">${ic(icn)}${label}${counts[href] != null ? `<span class="n">${counts[href]}</span>` : ''}</a>`).join('')}
        <div class="foot">
          <div class="who">${avatar(m)}<div><b>${esc(m.name)}</b><div class="muted" style="font-size:12px">${isLeader ? 'Administrador' : 'Monta escala'}</div></div></div>
          <a href="../" target="_blank" rel="noopener">${ic('phone', 'sm')} Abrir o app</a>
          <a href="#" data-act="logout">${ic('out', 'sm')} Sair</a>
        </div>
      </aside>
      <main><div class="wrap">${body}</div></main></div>`;
    if (keep) window.scrollTo(0, scrollY); else window.scrollTo(0, 0);
    after.forEach((f) => f()); after = [];
  }
  let after = [];

  /* ---------------- Login ---------------- */
  function renderLogin() {
    $root.innerHTML = `<div class="login"><form id="lg">
      <div class="brand"><img src="../icons/logo.png" alt=""><div><h1>Painel do louvor</h1><p>Ministério de Louvor ICVJ</p></div></div>
      <p>Entre com a mesma conta que você usa no app.</p>
      <div class="field"><label for="lg-email">E-mail</label><input id="lg-email" type="email" autocomplete="username" required></div>
      <div class="field"><label for="lg-pw">Senha</label><span class="pw"><input id="lg-pw" type="password" autocomplete="current-password" required><button type="button" class="pw-eye" data-act="pwEye" data-for="lg-pw" aria-label="Mostrar senha" aria-pressed="false">${ic('eye', 'sm')}</button></span></div>
      <button class="btn primary" type="submit">Entrar</button>
      <p style="font-size:13px">Ainda não tem conta? Crie pelo <a href="../">app</a> com o código do ministério.</p>
    </form></div>`;
    document.getElementById('lg').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const b = ev.target.querySelector('button'); b.disabled = true;
      const { error } = await sb.auth.signInWithPassword({ email: document.getElementById('lg-email').value.trim().toLowerCase(), password: document.getElementById('lg-pw').value });
      if (error) { b.disabled = false; toast(errMsg(error)); }
    });
  }

  /* ---------------- Visão geral ---------------- */
  function viewHome() {
    const next = upcoming();
    const soon = next.filter((e) => e.date <= addDays(todayISO(), 30));
    const pend = next.reduce((n, e) => n + stats(e).pend, 0);
    const att = [];
    soon.forEach((e) => {
      const st = stats(e);
      if (!e.published) att.push({ e, t: filled(e) ? 'Escala ainda não publicada' : 'Escala ainda vazia', cls: 'warn' });
      else if (filled(e) < ROLES.length) att.push({ e, t: `${ROLES.length - filled(e)} função(ões) sem ninguém`, cls: 'warn' });
      if (st.bad) att.push({ e, t: `${st.bad} pessoa(s) não podem servir`, cls: 'bad' });
      if (!e.setlist.length) att.push({ e, t: 'Sem repertório', cls: '' });
    });
    const noChart = S.songs.filter((s) => !s.chart.trim()).length;
    return `<div class="head"><div class="grow"><h1>Olá, ${esc(first(me()))}</h1><div class="sub">O que está acontecendo no ministério</div></div>
      <div class="actions"><button class="btn" data-act="bulkEvents">${ic('cal', 'sm')} Criar vários cultos</button><button class="btn primary" data-act="newSong">${ic('plus', 'sm')} Nova música</button></div></div>
      <div class="grid g4">
        <a class="card stat" href="#/escalas" style="text-decoration:none;color:inherit"><div class="v">${next.length}</div><div class="l">cultos agendados</div></a>
        <div class="card stat"><div class="v">${pend}</div><div class="l">confirmações aguardando</div></div>
        <a class="card stat" href="#/musicas" style="text-decoration:none;color:inherit"><div class="v">${S.songs.length}</div><div class="l">músicas${noChart ? ` · ${noChart} sem cifra` : ''}</div></a>
        <a class="card stat" href="#/equipe" style="text-decoration:none;color:inherit"><div class="v">${S.people.length}</div><div class="l">pessoas na equipe</div></a>
      </div>
      <div class="grid g2">
        <div class="card"><div class="ch"><h2>Próximos cultos</h2><a class="btn sm" href="#/escalas">Ver grade</a></div>
          ${next.length ? `<div class="tscroll"><table class="t"><thead><tr><th>Data</th><th>Culto</th><th>Equipe</th><th>Situação</th></tr></thead><tbody>
          ${next.slice(0, 8).map((e) => { const st = stats(e); return `<tr class="clickable" data-go="#/escala/${e.id}"><td><b>${fmtShort(e.date)}</b> <span class="muted">${esc(e.time)}</span></td><td>${esc(e.title)}</td><td>${filled(e)}/${ROLES.length}${st.n ? ` <span class="muted">· ${st.ok} ok</span>` : ''}</td><td>${e.published ? '<span class="pill ok">Publicada</span>' : '<span class="pill warn">Rascunho</span>'}</td></tr>`; }).join('')}
          </tbody></table></div>` : `<div class="empty">Nenhum culto agendado. <button class="btn link" data-act="bulkEvents">Criar cultos do mês</button></div>`}
        </div>
        <div class="card"><div class="ch"><h2>Precisa de atenção</h2><span class="muted" style="font-size:12px">próximos 30 dias</span></div>
          ${att.length ? `<div class="tscroll"><table class="t"><tbody>${att.slice(0, 10).map((a) => `<tr class="clickable" data-go="#/escala/${a.e.id}"><td><b>${fmtShort(a.e.date)}</b><div class="muted" style="font-size:12px">${esc(a.e.title)}</div></td><td><span class="pill ${a.cls}">${esc(a.t)}</span></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Tudo em ordem.</div>'}
        </div>
      </div>
      <div class="card"><div class="ch"><h2>Últimos avisos</h2>${isLeader ? '<a class="btn sm" href="#/avisos">Novo aviso</a>' : ''}</div>
        ${S.notices.slice(0, 3).map((n) => `<div class="notice"><div class="txt">${esc(n.text)}<div class="meta">${esc(n.author)} · ${ago(n.at)}</div></div></div>`).join('') || '<div class="empty">Nenhum aviso no mural.</div>'}
      </div>`;
  }

  /* ---------------- Escalas: grade do mês ---------------- */
  function personOptions(e, r, cur) {
    const used = {};
    ROLES.forEach((x) => { const p = e.team[x.key].pid; if (p && x.key !== r.key) used[p] = x.label; });
    const label = (p) => {
      const u = unavailOf(p.id, e.date);
      if (p.id === cur) return esc(p.name) + (u ? ' · indisponível' : '');
      return esc(p.name) + (u ? ' · indisponível' : used[p.id] ? ` · ${used[p.id]}` : ` · ${monthCount(p.id, e.date)}×`);
    };
    const opt = (p) => `<option value="${p.id}" ${p.id === cur ? 'selected' : ''}>${label(p)}</option>`;
    const sorted = S.people.slice().sort((a, b) => !!unavailOf(a.id, e.date) - !!unavailOf(b.id, e.date) || monthCount(a.id, e.date) - monthCount(b.id, e.date) || a.name.localeCompare(b.name, 'pt'));
    const fit = sorted.filter((p) => p.skills.includes(r.skill)), other = sorted.filter((p) => !p.skills.includes(r.skill));
    return `<option value="">—</option>${fit.length ? `<optgroup label="${esc(r.label)}">${fit.map(opt).join('')}</optgroup>` : ''}${other.length ? `<optgroup label="Outras pessoas">${other.map(opt).join('')}</optgroup>` : ''}`;
  }
  function slotSelect(e, r) {
    const slot = e.team[r.key];
    const off = slot.pid && (slot.status === 'indisponivel' || unavailOf(slot.pid, e.date));
    return `<select data-assign="${e.id}" data-role="${r.key}" class="${slot.pid ? 'set' : ''} ${off ? 'off' : ''}" aria-label="${esc(r.label)} em ${fmtShort(e.date)}">${personOptions(e, r, slot.pid)}</select>
      ${slot.pid && e.published ? `<span class="st ${slot.status}">${STATUS[slot.status] || slot.status}</span>` : ''}`;
  }
  let vista = (() => { try { return localStorage.getItem('painel-vista') || 'cartoes'; } catch (e) { return 'cartoes'; } })();
  const monthKey = (d) => iso(d).slice(0, 7);
  function monthStrip() {
    const base = new Date(); const out = [];
    for (let i = -1; i <= 5; i++) {
      const d = new Date(base.getFullYear(), base.getMonth() + i, 1), ym = monthKey(d);
      const n = S.events.filter((e) => e.date.slice(0, 7) === ym).length;
      out.push(`<button class="mchip ${ym === monthKey(month) ? 'on' : ''}" data-act="goMonth" data-ym="${ym}"><b>${MOL[d.getMonth()].slice(0, 3)}</b><small>${d.getFullYear()}</small><span>${n ? `${n} culto${n > 1 ? 's' : ''}` : 'vazio'}</span></button>`);
    }
    return out.join('');
  }
  function eventCard(e) {
    const st = stats(e), f = filled(e), past = e.date < todayISO();
    const d = parse(e.date);
    const team = ROLES.filter((r) => e.team[r.key].pid).map((r) => ({ r, p: person(e.team[r.key].pid), s: e.team[r.key].status })).filter((x) => x.p);
    return `<div class="ecard ${past ? 'past' : ''}">
      <a class="etop" href="#/escala/${e.id}">
        <div class="edate"><span>${WD[d.getDay()]}</span><b>${d.getDate()}</b><span>${MO[d.getMonth()]}</span></div>
        <div class="grow"><div class="et">${esc(e.title)}</div><div class="muted" style="font-size:13px">${esc(e.time)}${e.rDate ? ` · ensaio ${fmtShort(e.rDate)} ${esc(e.rTime || '')}` : ''}</div></div>
        ${e.published ? '<span class="pill ok">Publicada</span>' : past ? '<span class="pill">Não publicada</span>' : '<span class="pill warn">Rascunho</span>'}
      </a>
      <div class="bar" title="${f} de ${ROLES.length} funções"><i style="width:${Math.round((f / ROLES.length) * 100)}%"></i></div>
      <div class="muted" style="font-size:12px">${f}/${ROLES.length} funções${st.n && e.published ? ` · ${st.ok} confirmaram` : ''}${st.bad ? ` · <span style="color:var(--danger)">${st.bad} não podem</span>` : ''} · ${e.setlist.length} música${e.setlist.length === 1 ? '' : 's'}</div>
      <div class="eteam">${team.length ? team.map((x) => `<span class="tm ${x.s}" title="${esc(x.r.label)}: ${esc(x.p.name)}">${avatar(x.p)}<span><b>${esc(first(x.p))}</b><small>${esc(x.r.label)}</small></span></span>`).join('') : '<span class="muted" style="font-size:13px">Ninguém escalado ainda.</span>'}</div>
      <div class="eact"><a class="btn sm" href="#/escala/${e.id}">${ic('edit', 'sm')} Montar escala</a>${!e.published && !past ? `<button class="btn sm primary" data-act="publish" data-ev="${e.id}">${ic('send', 'sm')} Publicar</button>` : ''}</div>
    </div>`;
  }
  function viewEscalas() {
    const ym = monthKey(month);
    const evs = S.events.filter((e) => e.date.slice(0, 7) === ym);
    const drafts = evs.filter((e) => !e.published && e.date >= todayISO());
    const mName = MOL[month.getMonth()].toLowerCase();
    const empty = `<div class="card empty-big"><div class="eb-t">Nenhum culto em ${mName} ainda</div><div class="muted">Escolha como quer começar:</div>
      <div class="tiles">
        <button class="tile" data-act="newEvent">${ic('plus')}<b>Criar um culto</b><span>Escolha data e horário de um culto</span></button>
        <button class="tile" data-act="bulkEvents">${ic('cal')}<b>Criar vários de uma vez</b><span>Ex.: todos os domingos de ${mName}</span></button>
        <button class="tile" data-act="importEscalas">${ic('upload')}<b>Importar planilha</b><span>Traga a escala pronta do Excel</span></button>
      </div></div>`;
    const grade = `<div class="card tscroll" style="max-height:calc(100vh - 300px)"><table class="grade"><thead><tr><th class="ev">Culto</th>${ROLES.map((r) => `<th>${esc(r.label)}</th>`).join('')}<th>Repertório</th><th></th></tr></thead><tbody>
        ${evs.map((e) => `<tr class="${e.date < todayISO() ? 'past' : ''}">
          <td class="ev"><a href="#/escala/${e.id}" style="text-decoration:none;color:inherit"><div class="d">${fmtShort(e.date)} · ${esc(e.time)}</div><div class="s">${esc(e.title)}</div></a></td>
          ${ROLES.map((r) => `<td>${slotSelect(e, r)}</td>`).join('')}
          <td><a class="btn sm" href="#/escala/${e.id}">${e.setlist.length ? `${e.setlist.length} música${e.setlist.length > 1 ? 's' : ''}` : 'Montar'}</a></td>
          <td>${e.published ? '<span class="pill ok">Publicada</span>' : `<button class="btn sm primary" data-act="publish" data-ev="${e.id}">Publicar</button>`}</td>
        </tr>`).join('')}
        </tbody></table></div>`;
    return `<div class="head"><div class="grow"><h1>Escalas</h1><div class="sub">Escolha o mês, crie os cultos e monte a equipe de cada um.</div></div>
      <div class="actions"><button class="btn" data-act="importEscalas">${ic('upload', 'sm')} Importar planilha</button><button class="btn" data-act="bulkEvents">${ic('cal', 'sm')} Criar vários cultos</button><button class="btn primary" data-act="newEvent">${ic('plus', 'sm')} Novo culto</button></div></div>
      <div class="months"><button class="btn icon" data-act="month" data-d="-1" aria-label="Mês anterior">${ic('left')}</button><div class="mstrip">${monthStrip()}</div><button class="btn icon" data-act="month" data-d="1" aria-label="Próximo mês">${ic('right')}</button></div>
      ${evs.length ? `<div class="toolbar">
        <b style="font-size:17px">${MOL[month.getMonth()]} ${month.getFullYear()}</b><span class="muted">${evs.length} culto${evs.length > 1 ? 's' : ''}</span>
        <div class="seg" role="tablist" aria-label="Modo de ver"><button role="tab" class="${vista === 'cartoes' ? 'on' : ''}" aria-selected="${vista === 'cartoes'}" data-act="vista" data-v="cartoes">Cartões</button><button role="tab" class="${vista === 'grade' ? 'on' : ''}" aria-selected="${vista === 'grade'}" data-act="vista" data-v="grade">Grade (preencher rápido)</button></div>
        <span style="flex:1"></span>
        ${drafts.length ? `<button class="btn" data-act="autofill">${ic('wand', 'sm')} Sugerir pessoas nos vazios</button><button class="btn primary" data-act="publishMonth">${ic('send', 'sm')} Publicar ${drafts.length} rascunho${drafts.length > 1 ? 's' : ''}</button>` : ''}
      </div>
      ${vista === 'grade' ? grade + '<p class="muted" style="margin:0;font-size:13px">O número ao lado do nome é quantas vezes a pessoa já está escalada no mês. Quem marcou indisponibilidade aparece no fim da lista.</p>' : `<div class="ecards">${evs.map(eventCard).join('')}<button class="ecard add" data-act="newEvent">${ic('plus')}<b>Novo culto em ${mName}</b></button></div>`}` : empty}`;
  }
  async function assign(evId, rk, pid) {
    const e = event(evId);
    try {
      if (pid) {
        const dup = ROLES.filter((x) => x.key !== rk && e.team[x.key].pid === pid && x.skill === roleDef(rk).skill);
        for (const x of dup) await must(sb.from('assignments').delete().eq('event_id', e.id).eq('role_key', x.key));
        await must(sb.from('assignments').upsert({ event_id: e.id, role_key: rk, member_id: pid, status: unavailOf(pid, e.date) ? 'indisponivel' : 'pendente' }, { onConflict: 'event_id,role_key' }));
        if (e.published) notify('escalado', { event_id: e.id, member_id: pid });
        toast(`${first(person(pid))} em ${roleDef(rk).label.toLowerCase()} · ${fmtShort(e.date)}`);
      } else {
        await must(sb.from('assignments').delete().eq('event_id', e.id).eq('role_key', rk));
        toast('Função deixada vazia.');
      }
    } catch (err) { toast(errMsg(err)); }
    await reload();
  }
  function suggestFor(e, r, taken) {
    return S.people
      .filter((p) => p.skills.includes(r.skill) && !taken.has(p.id) && !unavailOf(p.id, e.date))
      .sort((a, b) => monthCount(a.id, e.date) - monthCount(b.id, e.date) || Math.random() - 0.5)[0];
  }

  /* ---------------- Escala de um culto ---------------- */
  function viewEscala(id) {
    const e = event(id);
    if (!e) return `<div class="head"><div class="grow"><h1>Culto não encontrado</h1></div></div><a class="btn" href="#/escalas">Voltar para escalas</a>`;
    const st = stats(e);
    // Quem ministra: só quem está escalado na voz deste culto (Ministro(a) e backing vocals)
    const voz = ['ministro', 'bv1', 'bv2'].map((k) => e.team[k].pid).filter((x, i, a) => x && a.indexOf(x) === i).map(person).filter(Boolean);
    const pool = voz.length ? voz : S.people.filter((p) => p.skills.includes('ministro'));
    const leadOpts = (cur) => { const l = pool.slice(); if (cur && !l.some((p) => p.id === cur) && person(cur)) l.push(person(cur)); return l; };
    const songsSorted = S.songs.slice().sort((a, b) => a.title.localeCompare(b.title, 'pt'));
    const unav = S.people.filter((p) => unavailOf(p.id, e.date));
    const idx = S.events.indexOf(e), prev = S.events[idx - 1], next = S.events[idx + 1];
    after.push(() => { month = new Date(parse(e.date).getFullYear(), parse(e.date).getMonth(), 1); });
    return `<div class="crumbs"><a href="#/escalas">${ic('left', 'sm')} Escalas de ${MOL[parse(e.date).getMonth()].toLowerCase()}</a><span style="flex:1"></span>
        ${prev ? `<a class="btn sm" href="#/escala/${prev.id}" title="${esc(prev.title)}">${ic('left', 'sm')} ${fmtShort(prev.date)}</a>` : ''}${next ? `<a class="btn sm" href="#/escala/${next.id}" title="${esc(next.title)}">${fmtShort(next.date)} ${ic('right', 'sm')}</a>` : ''}</div>
      <div class="head"><div class="grow"><h1>${esc(e.title)}</h1><div class="sub">${fmtLong(e.date)} às ${esc(e.time)}${e.rDate ? ` · ensaio ${fmtShort(e.rDate)} às ${esc(e.rTime || '16:00')}` : ''}</div></div>
      <div class="actions"><button class="btn" data-act="editEvent" data-ev="${e.id}">${ic('edit', 'sm')} Editar culto</button>
      ${e.published ? `<span class="pill ok" style="align-self:center">Publicada</span><button class="btn" data-act="unpublish" data-ev="${e.id}">Voltar para rascunho</button>` : `<button class="btn primary" data-act="publish" data-ev="${e.id}">${ic('send', 'sm')} Publicar escala</button>`}</div></div>
      <div class="grid g2">
        <div class="card"><div class="ch"><h2>Equipe</h2><span class="muted" style="font-size:13px">${filled(e)}/${ROLES.length} · ${st.ok} confirmaram${st.bad ? ` · ${st.bad} não podem` : ''}</span><button class="btn sm" data-act="autofillOne" data-ev="${e.id}">${ic('wand', 'sm')} Sugerir vazios</button></div>
          <div class="cb"><table class="t grade"><tbody>${ROLES.map((r) => `<tr><td style="width:150px"><b>${esc(r.label)}</b></td><td>${slotSelect(e, r)}</td></tr>`).join('')}</tbody></table>
          ${unav.length ? `<div class="note warn" style="margin-top:12px"><b>Indisponíveis nesta data:</b> ${unav.map((p) => `${esc(p.name)}${unavailOf(p.id, e.date).reason ? ` (${esc(unavailOf(p.id, e.date).reason)})` : ''}`).join(', ')}</div>` : ''}</div>
        </div>
        <div class="card"><div class="ch"><h2>Repertório</h2><span class="muted" style="font-size:13px">${e.setlist.length} música${e.setlist.length === 1 ? '' : 's'}</span></div>
          <div class="cb" style="display:grid;gap:12px">
            ${e.setlist.length ? `<div class="setlist">${e.setlist.map((x, i) => { const s = song(x.songId); return `<div class="it"><span class="n">${i + 1}</span><div><b>${s ? esc(s.title) : '<span class="muted">Música removida</span>'}</b><div class="muted" style="font-size:12px">${s ? esc(s.cat) : ''}${s && s.cc ? ` · <a href="${esc(ccLink(s.cc, x.key))}" target="_blank" rel="noopener" title="Abrir no Cifra Club em ${esc(x.key)}">Cifra Club ${ic('ext', 'sm')}</a>` : ''}</div></div>
              <select data-setkey="${i}" data-ev="${e.id}" aria-label="Tom">${ALL_KEYS.map((k) => `<option ${k === x.key ? 'selected' : ''}>${k}</option>`).join('')}</select>
              <select data-setlead="${i}" data-ev="${e.id}" aria-label="Quem ministra" title="Quem ministra esta música">${leadOpts(x.lead).map((p) => `<option value="${p.id}" ${p.id === x.lead ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
              <div style="display:flex;gap:2px"><button class="btn icon" data-act="setMove" data-ev="${e.id}" data-i="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Subir">↑</button><button class="btn icon" data-act="setMove" data-ev="${e.id}" data-i="${i}" data-d="1" ${i < e.setlist.length - 1 ? '' : 'disabled'} aria-label="Descer">↓</button><button class="btn icon danger" data-act="setRm" data-ev="${e.id}" data-i="${i}" aria-label="Tirar">${ic('x', 'sm')}</button></div></div>`; }).join('')}</div>` : '<div class="muted">Nenhuma música ainda.</div>'}
            ${S.songs.length ? `<div class="setlist">${voz.length ? '' : '<div class="note warn">Ninguém escalado como Ministro(a) ou Backing vocal neste culto ainda. Escale ao lado para a lista de quem ministra ficar certa.</div>'}<div class="it sa-add" style="background:none;padding:0;grid-template-columns:2fr 80px 1.3fr auto;align-items:end">
              <label class="sa-f"><span>Música</span><select id="sa-song"><option value="">Escolha uma música…</option>${songsSorted.map((s) => `<option value="${s.id}">${esc(s.title)} (${esc(s.key)})</option>`).join('')}</select>
              </label><label class="sa-f"><span>Tom</span><select id="sa-key">${ALL_KEYS.map((k) => `<option>${k}</option>`).join('')}</select></label>
              <label class="sa-f"><span>Quem ministra</span><select id="sa-lead" ${pool.length ? '' : 'disabled'}>${pool.map((p) => `<option value="${p.id}" ${p.id === (e.team.ministro.pid || '') ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
              <button class="btn primary" data-act="setAdd" data-ev="${e.id}">${ic('plus', 'sm')} Adicionar</button></div></div>` : '<div class="note">Cadastre músicas na aba Músicas para montar o repertório.</div>'}
          </div>
        </div>
      </div>
      <div><button class="btn danger" data-act="delEvent" data-ev="${e.id}">${ic('trash', 'sm')} Excluir este culto</button></div>`;
  }
  const repKey = (pid, sid) => { const r = S.rep.find((x) => x.pid === pid && x.songId === sid); return r && r.key; };
  // repertório do culto pela função set_setlist do banco; se ela ainda não existir, grava direto
  async function writeSetlist(id, list) {
    const r = await sb.rpc('set_setlist', { p_event: id, p_setlist: list });
    if (r.error && /set_setlist|function|schema cache/i.test(r.error.message || '') && r.error.code !== 'P0001') return must(sb.from('events').update({ setlist: list }).eq('id', id));
    return must(r);
  }
  const saveSetlist = (e, list, msg) => act(() => writeSetlist(e.id, list), msg);

  /* ---------------- Janelas (modais) ---------------- */
  function modal(title, body, foot, opts = {}) {
    $modal.innerHTML = `<div class="pfundo"><div class="pjanela ${opts.wide ? 'larga' : ''}" role="group" aria-label="${esc(title)}">
      <div class="pj-cab"><h2>${esc(title)}</h2><button class="btn icon" data-act="close" aria-label="Fechar">${ic('x')}</button></div>
      <div class="pj-corpo">${body}</div>${foot ? `<div class="pj-rodape">${foot}</div>` : ''}</div></div>`;
    const m = $modal.querySelector('.pjanela');
    $modal.querySelector('.pfundo').addEventListener('mousedown', (ev) => { if (ev.target === ev.currentTarget) closeModal(); });
    const f = m.querySelector('input:not([type=checkbox]), textarea, select'); if (f && !opts.noFocus) f.focus();
    return m;
  }
  // Mostra o erro dentro da janela aberta (e no aviso de baixo), com o detalhe que o banco devolveu
  function modalError(err) {
    const msg = errMsg(err);
    const extra = err && [err.details, err.hint, err.code ? 'código ' + err.code : ''].filter(Boolean).join(' · ');
    console.error('Painel:', err);
    toast(msg);
    const mb = $modal.querySelector('.pj-corpo'); if (!mb) return;
    let box = mb.querySelector('.merr');
    if (!box) { box = document.createElement('div'); box.className = 'note bad merr'; box.setAttribute('role', 'alert'); mb.prepend(box); }
    box.innerHTML = `<b>Não deu certo:</b> ${esc(msg)}${extra && extra !== msg ? `<div style="font-size:12px;margin-top:4px;opacity:.85">${esc(extra)}</div>` : ''}`;
    box.scrollIntoView({ block: 'nearest' });
  }
  function closeModal() { $modal.innerHTML = ''; if (dirty) render(); }
  function confirmBox(title, text, okLabel, onOk, danger = true) {
    const m = modal(title, `<p style="margin:0">${text}</p>`, `<button class="btn" data-act="close">Cancelar</button><button class="btn ${danger ? 'danger solid' : 'primary'}" id="cf-ok">${esc(okLabel)}</button>`, { noFocus: true });
    m.querySelector('#cf-ok').addEventListener('click', async (ev) => { ev.currentTarget.disabled = true; closeModal(); await onOk(); });
  }

  function eventForm(e) {
    // data sugerida: próximo domingo, ou o primeiro domingo do mês que está aberto na tela
    let d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7));
    if (monthKey(month) > monthKey(new Date())) { d = new Date(month); d.setDate(1 + ((7 - d.getDay()) % 7)); }
    const title = e ? e.title : CULTOS[0];
    const custom = !CULTOS.includes(title);
    const m = modal(e ? 'Editar culto' : 'Novo culto', `
      <div class="field"><label for="ev-title">Culto</label><select id="ev-title">${CULTOS.map((c) => `<option ${c === title ? 'selected' : ''}>${c}</option>`).join('')}<option value="__outro" ${custom ? 'selected' : ''}>Outro nome…</option></select></div>
      <div class="field" id="ev-custom-f" ${custom ? '' : 'hidden'}><label for="ev-custom">Nome do culto</label><input id="ev-custom" type="text" maxlength="80" value="${custom ? esc(title) : ''}"></div>
      <div class="row2"><div class="field"><label for="ev-date">Data</label><input id="ev-date" type="date" value="${e ? e.date : iso(d)}"></div><div class="field"><label for="ev-time">Horário</label><input id="ev-time" type="time" value="${e ? e.time : '18:00'}"></div></div>
      <div class="row2"><div class="field"><label for="ev-rd">Ensaio (opcional)</label><input id="ev-rd" type="date" value="${e && e.rDate ? e.rDate : ''}"></div><div class="field"><label for="ev-rt">Hora do ensaio</label><input id="ev-rt" type="time" value="${e && e.rTime ? e.rTime : '16:00'}"></div></div>`,
    `<button class="btn" data-act="close">Cancelar</button><button class="btn primary" id="ev-ok">${e ? 'Salvar' : 'Criar culto'}</button>`);
    const sel = m.querySelector('#ev-title');
    sel.addEventListener('change', () => { m.querySelector('#ev-custom-f').hidden = sel.value !== '__outro'; });
    m.querySelector('#ev-ok').addEventListener('click', async (ev) => {
      const t = sel.value === '__outro' ? m.querySelector('#ev-custom').value.trim() : sel.value;
      const date = m.querySelector('#ev-date').value, time = m.querySelector('#ev-time').value, rd = m.querySelector('#ev-rd').value;
      if (!t) { toast('Dê um nome para o culto.'); return; }
      if (!date || !time) { toast('Escolha a data e o horário.'); return; }
      const btn = ev.currentTarget; btn.disabled = true;
      const data = { title: t, date, time, rehearsal_date: rd || null, rehearsal_time: rd ? (m.querySelector('#ev-rt').value || '16:00') : null };
      try {
        if (e) { await must(sb.from('events').update(data).eq('id', e.id)); closeModal(); toast('Culto salvo.'); await reload(); }
        else {
          const r = await must(sb.from('events').insert(data).select('id').single());
          month = new Date(parse(date).getFullYear(), parse(date).getMonth(), 1);
          closeModal(); toast('Culto criado. Agora escolha a equipe.'); await reload(); location.hash = '#/escala/' + r.data.id;
        }
      } catch (err) { btn.disabled = false; modalError(err); }
    });
  }

  function bulkEvents() {
    const start = iso(month) < todayISO() ? todayISO() : iso(month);
    const end = iso(new Date(parse(start).getFullYear(), parse(start).getMonth() + 1, 0));
    const m = modal('Criar vários cultos', `
      <p class="muted" style="margin:0">Crie de uma vez todos os cultos de um período, por exemplo todos os domingos do mês. Depois é só preencher a equipe na grade.</p>
      <div class="field"><label for="be-title">Culto</label><select id="be-title">${CULTOS.map((c) => `<option>${c}</option>`).join('')}<option value="__outro">Outro nome…</option></select></div>
      <div class="field" id="be-custom-f" hidden><label for="be-custom">Nome do culto</label><input id="be-custom" type="text" maxlength="80"></div>
      <div class="field"><span class="lbl">Dias da semana</span><div class="chips" id="be-wd">${WDL.map((w, i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-wd="${i}" aria-pressed="${i === 0}">${w}</button>`).join('')}</div></div>
      <div class="row3"><div class="field"><label for="be-from">De</label><input id="be-from" type="date" value="${start}"></div><div class="field"><label for="be-to">Até</label><input id="be-to" type="date" value="${end}"></div><div class="field"><label for="be-time">Horário</label><input id="be-time" type="time" value="18:00"></div></div>
      <div class="row2"><label class="check"><input type="checkbox" id="be-reh"> Ensaio no mesmo dia</label><div class="field"><input id="be-rt" type="time" value="16:00" aria-label="Hora do ensaio" disabled></div></div>
      <div id="be-prev" class="note"></div>`,
    `<button class="btn" data-act="close">Cancelar</button><button class="btn primary" id="be-ok">Criar</button>`);
    const sel = m.querySelector('#be-title');
    const dates = () => {
      const wd = Array.from(m.querySelectorAll('#be-wd .chip.on')).map((c) => Number(c.dataset.wd));
      const a = m.querySelector('#be-from').value, b = m.querySelector('#be-to').value, out = [];
      if (!a || !b || b < a) return out;
      for (let d = a, n = 0; d <= b && n < 400; d = addDays(d, 1), n++) if (wd.includes(parse(d).getDay())) out.push(d);
      return out;
    };
    const title = () => (sel.value === '__outro' ? m.querySelector('#be-custom').value.trim() : sel.value);
    const upd = () => {
      m.querySelector('#be-custom-f').hidden = sel.value !== '__outro';
      m.querySelector('#be-rt').disabled = !m.querySelector('#be-reh').checked;
      const ds = dates(), t = title();
      const exist = ds.filter((d) => S.events.some((e) => e.date === d && norm(e.title) === norm(t)));
      const fresh = ds.length - exist.length;
      m.querySelector('#be-prev').innerHTML = !ds.length ? 'Nenhuma data no período escolhido.'
        : `Vai criar <b>${fresh}</b> culto${fresh === 1 ? '' : 's'}: ${ds.filter((d) => !exist.includes(d)).slice(0, 12).map(fmtShort).join(', ')}${fresh > 12 ? '…' : ''}${exist.length ? `<br>${exist.length} já existe${exist.length > 1 ? 'm' : ''} e ${exist.length > 1 ? 'serão pulados' : 'será pulado'}.` : ''}`;
      m.querySelector('#be-ok').disabled = !fresh;
      m.querySelector('#be-ok').textContent = fresh ? `Criar ${fresh} culto${fresh === 1 ? '' : 's'}` : 'Criar';
    };
    m.addEventListener('input', upd); m.addEventListener('change', upd);
    m.querySelector('#be-wd').addEventListener('click', (ev) => { const c = ev.target.closest('.chip'); if (!c) return; c.classList.toggle('on'); c.setAttribute('aria-pressed', c.classList.contains('on')); upd(); });
    upd();
    m.querySelector('#be-ok').addEventListener('click', async (ev) => {
      const t = title(); if (!t) { toast('Dê um nome para o culto.'); return; }
      const time = m.querySelector('#be-time').value || '18:00';
      const reh = m.querySelector('#be-reh').checked ? (m.querySelector('#be-rt').value || '16:00') : null;
      const rows = dates().filter((d) => !S.events.some((e) => e.date === d && norm(e.title) === norm(t)))
        .map((d) => ({ title: t, date: d, time, rehearsal_date: reh ? d : null, rehearsal_time: reh }));
      const btn = ev.currentTarget; btn.disabled = true;
      try {
        await must(sb.from('events').insert(rows));
        closeModal(); month = new Date(parse(rows[0].date).getFullYear(), parse(rows[0].date).getMonth(), 1);
        toast(`${rows.length} culto${rows.length > 1 ? 's criados' : ' criado'}.`); await reload(); location.hash = '#/escalas';
      } catch (err) { btn.disabled = false; modalError(err); }
    });
  }

  /* ---------------- Músicas ---------------- */
  function viewMusicas() {
    const q = norm(songQ);
    const flt = {
      '': ['Todas', () => true],
      sem: ['Sem cifra', (s) => !s.chart.trim()],
      ouvir: ['Sem link para ouvir', (s) => !s.media],
      ...(S.ccReady ? { cc: ['Sem link do Cifra Club', (s) => !s.cc] } : {}),
      nunca: ['Nunca tocadas', (s) => !playCount(s.id)],
    };
    const inCat = (s) => !songCat || s.cat === songCat;
    let list = S.songs.filter((s) => (!q || norm(s.title).includes(q)) && inCat(s) && flt[songFlt][1](s));
    const lp = {}; list.forEach((s) => { lp[s.id] = lastPlayed(s.id); });
    if (songSort === 'most') list.sort((a, b) => playCount(b.id) - playCount(a.id) || a.title.localeCompare(b.title, 'pt'));
    else if (songSort === 'last') list.sort((a, b) => (lp[a.id] || '').localeCompare(lp[b.id] || '') || a.title.localeCompare(b.title, 'pt'));
    else if (songSort === 'key') list.sort((a, b) => noteIdx(a.key) - noteIdx(b.key) || a.title.localeCompare(b.title, 'pt'));
    else list.sort((a, b) => a.title.localeCompare(b.title, 'pt'));
    const singers = (sid) => S.rep.filter((r) => r.songId === sid).map((r) => person(r.pid)).filter(Boolean);
    const showWho = S.rep.length > 0;
    const chips = Object.entries(flt).map(([k, [l, f]]) => {
      const n = S.songs.filter((s) => inCat(s) && f(s)).length;
      const warn = k && n;
      return `<button class="fchip ${songFlt === k ? 'on' : ''} ${warn ? 'warn' : ''}" data-act="songFlt" data-v="${k}"><b>${n}</b> ${l}</button>`;
    }).join('');
    return `<div class="head"><div class="grow"><h1>Músicas</h1><div class="sub">${S.songs.length} música${S.songs.length === 1 ? '' : 's'} no repertório do ministério. Clique numa música para editar, ver a cifra ou remover.</div></div>
      <div class="actions"><button class="btn" data-act="ccHelp">${ic('ext', 'sm')} Trazer do Cifra Club</button><button class="btn" data-act="importSongs">${ic('upload', 'sm')} Importar planilha</button><button class="btn primary" data-act="newSong">${ic('plus', 'sm')} Nova música</button></div></div>
      <div class="fchips" role="group" aria-label="Mostrar">${chips}</div>
      <div class="toolbar">
        <input type="search" id="song-q" placeholder="Buscar pelo nome…" value="${esc(songQ)}" aria-label="Buscar música">
        <label class="lsel"><span>Categoria</span><select id="song-cat"><option value="">Todas as categorias</option>${cats().map((c) => `<option ${c === songCat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label class="lsel"><span>Ordenar</span><select id="song-sort"><option value="title" ${songSort === 'title' ? 'selected' : ''}>Ordem alfabética</option><option value="most" ${songSort === 'most' ? 'selected' : ''}>Mais tocadas</option><option value="last" ${songSort === 'last' ? 'selected' : ''}>Há mais tempo sem tocar</option><option value="key" ${songSort === 'key' ? 'selected' : ''}>Por tom</option></select></label>
        <span class="muted">${list.length === S.songs.length ? '' : `Mostrando ${list.length} de ${S.songs.length}`}</span>
      </div>
      <div class="card tscroll">
        ${list.length ? `<table class="t songs"><thead><tr><th>Música</th><th>Tom</th><th class="num">BPM</th><th>Cifra</th><th>Ouvir</th>${showWho ? '<th>No repertório de</th>' : ''}<th>Tocada</th><th></th></tr></thead><tbody>
        ${list.map((s) => { const who = singers(s.id), n = playCount(s.id); return `<tr class="clickable" data-act="editSong" data-song="${s.id}" title="Clique para editar">
          <td><div class="cell-title">${esc(s.title)}</div><div class="muted sm">${esc(s.cat)}</div></td>
          <td><span class="keyb">${esc(s.key)}</span></td><td class="num muted">${s.bpm || ''}</td>
          <td>${s.chart.trim() ? `<span class="pill ok">${ic('check', 'sm')} Tem</span>` : '<span class="pill warn">Falta</span>'}${s.cc ? ` <a class="pill link" href="${esc(ccLink(s.cc, s.key))}" target="_blank" rel="noopener" data-stop title="Abrir no Cifra Club">${ic('ext', 'sm')} Cifra Club</a>` : ''}</td>
          <td>${s.media ? `<a class="pill link" href="${esc(s.media)}" target="_blank" rel="noopener" data-stop>${ic('play', 'sm')} Ouvir</a>` : '<span class="muted">—</span>'}</td>
          ${showWho ? `<td>${who.length ? `<div class="whos">${who.slice(0, 4).map((p) => `<span class="who" title="${esc(p.name)}${repKey(p.id, s.id) ? ' · tom ' + esc(repKey(p.id, s.id)) : ''}">${esc(first(p))}${repKey(p.id, s.id) ? ` <small>${esc(repKey(p.id, s.id))}</small>` : ''}</span>`).join('')}${who.length > 4 ? `<span class="muted">+${who.length - 4}</span>` : ''}</div>` : '<span class="muted">—</span>'}</td>` : ''}
          <td>${n ? `<b>${n}×</b> <span class="muted">· última ${fmtShort(lp[s.id])}</span>` : '<span class="muted">Nunca tocada</span>'}</td>
          <td class="go">${ic('edit', 'sm')}</td></tr>`; }).join('')}
        </tbody></table>` : `<div class="empty">${S.songs.length ? `Nenhuma música encontrada${songFlt || songCat || q ? '. <button class="btn link" data-act="songClear">Limpar filtros</button>' : '.'}` : 'Nenhuma música ainda. Cadastre uma por uma ou importe uma lista de uma planilha.'}</div>`}
      </div>`;
  }

  // pre (opcional): dados trazidos pelo botão "Enviar para o Louvor ICVJ" { title, chart, cc }
  function songForm(s, pre) {
    const allCats = cats();
    const m = modal(s ? 'Editar música' : 'Nova música', `<div class="editor">
      <div style="display:grid;gap:12px">
        <div class="field"><label for="sf-title">Título</label><input id="sf-title" type="text" maxlength="120" value="${s ? esc(s.title) : ''}" placeholder="Nome da música"></div>
        <div id="sf-dupe"></div>
        <div class="row2"><div class="field"><label for="sf-cat">Categoria</label><input id="sf-cat" type="text" list="sf-cats" maxlength="40" value="${esc(s ? s.cat : allCats[0])}"><datalist id="sf-cats">${allCats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
          <div class="field"><label for="sf-key">Tom original</label><select id="sf-key">${ALL_KEYS.map((k) => `<option ${s && s.key === k ? 'selected' : ''}>${k}</option>`).join('')}</select></div></div>
        <div class="row2"><div class="field"><label for="sf-bpm">BPM</label><input id="sf-bpm" type="number" min="20" max="300" value="${s ? s.bpm || 80 : 80}"></div>
          <div class="field"><label for="sf-sig">Compasso</label><select id="sf-sig">${['4/4', '3/4', '6/8', '2/4'].map((x) => `<option ${s && s.sig === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
        <div class="field"><label for="sf-media">Link para ouvir (YouTube, Spotify ou MP3)</label><input id="sf-media" type="url" value="${s ? esc(s.media) : ''}" placeholder="https://youtu.be/…"></div>
        <div class="field"><label for="sf-cc">Link do Cifra Club</label><div class="toolbar" style="flex-wrap:nowrap"><input id="sf-cc" type="url" value="${esc(pre && pre.cc ? pre.cc : s ? s.cc : '')}" placeholder="https://www.cifraclub.com.br/artista/musica/" style="flex:1"><button type="button" class="btn sm" id="sf-find">${ic('search', 'sm')} Procurar</button><button type="button" class="btn sm" id="sf-ccopen" title="Abrir o link no Cifra Club">${ic('ext', 'sm')} Abrir</button></div>
          <div class="muted" style="font-size:12px;margin-top:4px">${S.ccReady ? 'Procure a música no Cifra Club, escolha a versão e cole aqui o endereço da página. No app aparece o botão “Cifra Club”, que abre já no tom do culto.' : 'Para guardar este link, rode no Supabase a atualização <b>supabase/migrations/20261216_cifraclub.sql</b>.'}</div></div>
        <div class="field"><label for="sf-chart">Cifra</label><textarea id="sf-chart" class="mono" rows="16" spellcheck="false" placeholder="Cole aqui a cifra copiada do site. Acordes na linha de cima da letra; seções entre colchetes, ex.: [Refrão]">${s ? esc(s.chart) : ''}</textarea></div>
        <div class="toolbar"><button type="button" class="btn sm" id="sf-tidy">${ic('wand', 'sm')} Organizar cifra</button></div>
      </div>
      <div style="display:grid;gap:8px"><div class="toolbar"><span class="lbl">Prévia no tom</span><select id="sf-pv" style="width:auto">${ALL_KEYS.map((k) => `<option>${k}</option>`).join('')}</select></div><div class="preview" id="sf-prev"></div></div>
    </div>`, `${s && isLeader ? `<button class="btn danger left" data-act="delSong" data-song="${s.id}">${ic('trash', 'sm')} Remover</button>` : ''}<button class="btn" data-act="close">Cancelar</button>${s ? '' : '<button class="btn" id="sf-ok2">Salvar e cadastrar outra</button>'}<button class="btn primary" id="sf-ok">Salvar</button>`, { wide: true });
    const ta = m.querySelector('#sf-chart'), key = m.querySelector('#sf-key'), pv = m.querySelector('#sf-pv'), prev = m.querySelector('#sf-prev');
    pv.value = key.value;
    let pvTouched = false;
    const draw = () => { if (!pvTouched) pv.value = key.value; prev.innerHTML = ta.value.trim() ? renderChart(ta.value, key.value, pv.value) : '<span class="muted" style="font-family:var(--font)">A cifra aparece aqui como no app.</span>'; };
    ta.addEventListener('input', draw); key.addEventListener('change', draw); pv.addEventListener('change', () => { pvTouched = true; draw(); }); draw();
    const tidy = (txt) => {
      const r = cleanChart(txt); ta.value = r.chart; if (r.key) key.value = r.key; draw();
      toast(!r.key ? 'Cifra organizada. Confira o tom original.' : r.guess ? `Cifra organizada. Tom provável: ${r.key}. Confira.` : `Cifra organizada. Tom ${r.key} reconhecido.`);
    };
    ta.addEventListener('paste', (ev) => { const txt = (ev.clipboardData || window.clipboardData).getData('text'); if (!txt || ta.value.trim()) return; ev.preventDefault(); tidy(txt); });
    m.querySelector('#sf-tidy').addEventListener('click', () => { if (!ta.value.trim()) { toast('Cole a cifra no campo primeiro.'); return; } tidy(ta.value); });
    m.querySelector('#sf-find').addEventListener('click', () => {
      const t = m.querySelector('#sf-title').value.trim();
      if (!t) { toast('Escreva o nome da música primeiro.'); return; }
      window.open(ccSearch(t), '_blank', 'noopener');
    });
    m.querySelector('#sf-ccopen').addEventListener('click', () => {
      const u = ccClean(m.querySelector('#sf-cc').value);
      if (!u) { toast('Cole primeiro o link de uma página do Cifra Club.'); return; }
      window.open(ccLink(u, key.value), '_blank', 'noopener');
    });
    if (pre) {
      if (pre.title && !s) m.querySelector('#sf-title').value = pre.title;
      if (pre.chart) { const r = cleanChart(pre.chart); ta.value = r.chart; if (r.key) key.value = r.key; draw(); }
      toast(s ? `Cifra nova de “${s.title}” carregada. Confira e clique em Salvar.` : 'Cifra trazida do Cifra Club. Confira o tom e clique em Salvar.');
    }
    if (!s) m.querySelector('#sf-title').addEventListener('input', (ev) => {
      const q = norm(ev.target.value);
      const hits = q.length < 3 ? [] : S.songs.filter((x) => norm(x.title).includes(q)).slice(0, 3);
      m.querySelector('#sf-dupe').innerHTML = hits.length ? `<div class="note warn">Já cadastrada: ${hits.map((x) => `<button type="button" class="btn link" data-act="editSong" data-song="${x.id}">${esc(x.title)} (${esc(x.key)})</button>`).join(', ')}</div>` : '';
    });
    const save = async (btn, again) => {
      const title = m.querySelector('#sf-title').value.trim();
      if (!title) { toast('Dê um título para a música.'); return; }
      const media = m.querySelector('#sf-media').value.trim();
      if (media && !/^https?:\/\/\S+$/.test(media)) { toast('O link para ouvir precisa começar com https://'); return; }
      const ccRaw = m.querySelector('#sf-cc').value.trim(), cc = ccClean(ccRaw);
      if (ccRaw && !cc) { toast('O link do Cifra Club precisa ser de uma página do cifraclub.com.br.'); return; }
      const data = { title, cat: m.querySelector('#sf-cat').value.trim() || 'Adoração', key: key.value, bpm: Math.min(300, Math.max(20, Number(m.querySelector('#sf-bpm').value) || 80)), sig: m.querySelector('#sf-sig').value, chart: ta.value, media_url: media || null };
      if (S.ccReady) data.cifraclub_url = cc;
      btn.disabled = true;
      try {
        if (s) await must(sb.from('songs').update(data).eq('id', s.id)); else await must(sb.from('songs').insert(data));
        toast(s ? 'Música salva.' : `“${title}” cadastrada.`);
        closeModal(); await reload();
        if (again) songForm(null);
      } catch (err) { btn.disabled = false; modalError(err); }
    };
    m.querySelector('#sf-ok').addEventListener('click', (ev) => save(ev.currentTarget, false));
    const ok2 = m.querySelector('#sf-ok2'); if (ok2) ok2.addEventListener('click', (ev) => save(ev.currentTarget, true));
  }

  /* ---------------- Botão "Enviar para o Louvor ICVJ" (favorito do navegador) ----------------
     Quem monta o repertório abre a cifra no Cifra Club, clica no favorito e a cifra que está na tela
     (no tom que está na tela) abre aqui no formulário da música, para conferir e salvar. É o mesmo que
     copiar e colar, uma música por vez: nada é baixado em massa nem pelo servidor.
     A cifra vai no fim do endereço (depois do #), que não é enviado a servidor nenhum. */
  function ccBookmarklet() {
    const src = `(function(){var p=document.querySelector('pre');if(!/(^|\\.)cifraclub\\.com(\\.br)?$/.test(location.hostname)||!p||!p.textContent.trim()){alert('Abra a página de uma cifra no Cifra Club e clique de novo.');return}`
      + `var t='';document.querySelectorAll('script[type="application/ld+json"]').forEach(function(s){try{var j=JSON.parse(s.textContent);if(j['@type']==='MusicComposition'&&j.name)t=j.name}catch(e){}});`
      + `if(!t){var h=document.querySelector('h1');t=h?h.textContent.split('(')[0].trim():''}`
      + `var b=document.querySelector('[data-anchor="--chord-tone"]'),k=b?b.textContent:'',f=k.match(/forma de ([A-G][#b]?)/);k=f?f[1]:k.split(' ')[0];`
      + `window.open(${JSON.stringify(location.origin + location.pathname)}+'#/cifraclub/'+encodeURIComponent(JSON.stringify({t:t,k:k,u:location.origin+location.pathname,c:p.textContent})),'_blank')})()`;
    return 'javascript:' + encodeURIComponent(src);
  }
  function ccHelp() {
    const m = modal('Trazer cifras do Cifra Club', `<div style="display:grid;gap:14px;max-width:560px">
      <p style="margin:0">Com este botão, a cifra que você está vendo no Cifra Club vem direto para cá, sem copiar e colar. Funciona no computador (Chrome, Edge, Firefox ou Safari).</p>
      <div><b>1. Instale uma vez:</b> arraste o botão verde abaixo até a barra de favoritos do navegador. Se a barra não aparece, aperte Ctrl+Shift+B (no Mac, Cmd+Shift+B).</div>
      <div style="text-align:center;padding:8px"><a class="btn primary" id="cc-bm" style="text-decoration:none" href="${esc(ccBookmarklet())}" title="Arraste para a barra de favoritos">${ic('send', 'sm')} Enviar para o Louvor ICVJ</a></div>
      <div><b>2. Use:</b> abra a música no Cifra Club, escolha a versão e o tom, e clique em <b>Enviar para o Louvor ICVJ</b> nos favoritos. O painel abre com a música preenchida (ou com a música que já existe aqui, com a cifra nova). Confira e clique em Salvar.</div>
      <div class="muted" style="font-size:13px">A cifra continua sendo do Cifra Club e de quem a escreveu. Use só para o ministério, uma música por vez, como faria copiando e colando.</div>
      <div class="toolbar"><a class="btn" style="text-decoration:none" href="https://www.cifraclub.com.br/" target="_blank" rel="noopener">${ic('ext', 'sm')} Abrir o Cifra Club</a></div>
    </div>`, '<button class="btn primary" data-act="close">Entendi</button>', { noFocus: true });
    m.querySelector('#cc-bm').addEventListener('click', (ev) => { ev.preventDefault(); toast('Arraste este botão para a barra de favoritos. Depois clique nele numa página de cifra do Cifra Club.'); });
  }
  function receiveCc() {
    let d = null;
    try { d = JSON.parse(decodeURIComponent(location.hash.slice('#/cifraclub/'.length))); } catch (e) { d = null; }
    history.replaceState(null, '', location.pathname + location.search + '#/musicas');
    render();
    if (!d || typeof d.c !== 'string' || !d.c.trim()) { toast('Não deu para ler a cifra enviada. Abra a página da música no Cifra Club e tente de novo.'); return; }
    const cc = ccClean(d.u);
    const title = String(d.t || '').trim().slice(0, 120);
    const k = normKey(d.k);
    const chart = (k ? 'Tom: ' + k + '\n' : '') + String(d.c).slice(0, 40000);
    const n = norm(title);
    // se a música já está cadastrada (mesmo link ou mesmo nome), abre ela para trocar a cifra
    const hit = (cc && S.songs.find((x) => x.cc && ccClean(x.cc) === cc)) || (n && S.songs.find((x) => norm(x.title) === n)) || null;
    songForm(hit, { title, chart, cc });
  }

  /* ---------------- Planilhas: Excel (.xlsx), CSV ou linhas coladas ---------------- */
  // Texto colado de planilha (tabulação) ou CSV (vírgula ou ponto e vírgula) -> linhas e colunas
  function textToRows(text) {
    const lines = String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
    if (!lines.length) return [];
    const probe = lines.find((l) => /[\t;,]/.test(l)) || lines[0];
    const sep = lines.some((l) => l.includes('\t')) ? '\t' : (probe.split(';').length > probe.split(',').length ? ';' : ',');
    const split = (l) => {
      if (sep === '\t') return l.split('\t');
      const out = []; let cur = '', q = false;
      for (let i = 0; i < l.length; i++) {
        const c = l[i];
        if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
        else if (c === sep && !q) { out.push(cur); cur = ''; } else cur += c;
      }
      out.push(cur); return out;
    };
    return lines.map((l) => split(l).map((c) => c.trim()));
  }
  // Leitor de .xlsx sem biblioteca: o arquivo é um zip com XML dentro (primeira aba da planilha)
  async function readXlsx(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Arquivo de Excel inválido. Salve como .xlsx e tente de novo.');
    const files = {};
    let p = dv.getUint32(eocd + 16, true);
    const n = dv.getUint16(eocd + 10, true), dec = new TextDecoder();
    for (let k = 0; k < n && dv.getUint32(p, true) === 0x02014b50; k++) {
      const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      files[dec.decode(u8.subarray(p + 46, p + 46 + nl))] = { method, size, off };
      p += 46 + nl + xl + cl;
    }
    const read = async (name) => {
      const f = files[name]; if (!f) return null;
      const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true);
      const data = u8.subarray(start, start + f.size);
      if (f.method === 0) return dec.decode(data);
      if (!window.DecompressionStream) throw new Error('Este navegador não abre .xlsx. Use o Chrome atualizado ou salve como CSV.');
      const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      return dec.decode(out);
    };
    const xml = (t) => new DOMParser().parseFromString(t, 'application/xml');
    const tags = (node, t) => Array.from(node.getElementsByTagNameNS('*', t));
    // primeira aba, na ordem do arquivo
    let sheetPath = 'xl/worksheets/sheet1.xml';
    const wb = await read('xl/workbook.xml'), rels = await read('xl/_rels/workbook.xml.rels');
    if (wb && rels) {
      const first = tags(xml(wb), 'sheet')[0];
      const rid = first && (first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
      const rel = tags(xml(rels), 'Relationship').find((r) => r.getAttribute('Id') === rid);
      if (rel) { const t = rel.getAttribute('Target').replace(/^\//, ''); sheetPath = t.startsWith('xl/') ? t : 'xl/' + t; }
    }
    const ssTxt = await read('xl/sharedStrings.xml');
    const shared = ssTxt ? tags(xml(ssTxt), 'si').map((si) => tags(si, 't').map((t) => t.textContent).join('')) : [];
    // estilos de data: para transformar números do Excel em datas e horas
    const dateStyles = new Set();
    const stTxt = await read('xl/styles.xml');
    if (stTxt) {
      const st = xml(stTxt);
      const custom = {}; tags(st, 'numFmt').forEach((f) => { custom[f.getAttribute('numFmtId')] = f.getAttribute('formatCode') || ''; });
      const xfs = tags(st, 'cellXfs')[0];
      if (xfs) Array.from(xfs.children).forEach((xf, i) => {
        const id = Number(xf.getAttribute('numFmtId'));
        if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (custom[id] && /[dmyhs]/i.test(custom[id].replace(/"[^"]*"|\[[^\]]*\]/g, '')))) dateStyles.add(i);
      });
    }
    const sheetTxt = await read(sheetPath);
    if (!sheetTxt) throw new Error('Não encontrei a planilha dentro do arquivo.');
    const rows = [];
    const colIdx = (ref) => { let c = 0; for (const ch of ref.replace(/\d+/g, '')) c = c * 26 + ch.charCodeAt(0) - 64; return c - 1; };
    const serial = (v) => {
      const d = new Date(Math.round((v - 25569) * 864e5));
      const day = Math.floor(v), frac = v - day;
      const t = Math.round(frac * 1440), time = `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`;
      if (day === 0) return time;
      const ds = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
      return frac > 0.0001 ? `${ds} ${time}` : ds;
    };
    tags(xml(sheetTxt), 'row').forEach((r) => {
      const row = [];
      tags(r, 'c').forEach((c) => {
        const type = c.getAttribute('t'), v = tags(c, 'v')[0];
        let val = '';
        if (type === 's') val = shared[Number(v && v.textContent)] || '';
        else if (type === 'inlineStr') val = tags(c, 't').map((t) => t.textContent).join('');
        else if (v) {
          val = v.textContent;
          if (type !== 'str' && type !== 'b' && type !== 'e' && dateStyles.has(Number(c.getAttribute('s') || 0)) && !isNaN(Number(val))) val = serial(Number(val));
        }
        row[colIdx(c.getAttribute('r') || '')] = String(val).trim();
      });
      const full = Array.from(row, (x) => x || '');
      if (full.some(Boolean)) rows.push(full);
    });
    return rows;
  }
  async function readFileRows(file) {
    const buf = await file.arrayBuffer();
    const u8 = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
    if (u8[0] === 0x50 && u8[1] === 0x4b) return readXlsx(buf); // .xlsx (zip)
    if (/\.xls$/i.test(file.name)) throw new Error('Arquivo .xls antigo. No Excel, use Salvar como > Pasta de Trabalho do Excel (.xlsx).');
    return textToRows(new TextDecoder().decode(buf));
  }
  const rowsToText = (rows) => rows.map((r) => r.map((c) => String(c || '').replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
  function downloadCsv(name, rows) {
    const csv = '﻿' + rows.map((r) => r.map((c) => (/[;"\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // Importar uma lista de músicas copiada de uma planilha (Excel, Google Planilhas) ou de um arquivo
  function parseSongList(text) {
    let rows = textToRows(text);
    if (!rows.length) return [];
    // cabeçalho: descobre a ordem das colunas pelos nomes
    let cols = { title: 0, key: 1, cat: 2, bpm: 3, media: 4 };
    const h = rows[0].map(norm);
    const find = (re) => h.findIndex((x) => re.test(x));
    if (h.some((x) => /^(titulo|musica|nome|title|song)/.test(x))) {
      cols = { title: find(/^(titulo|musica|nome|title|song)/), key: find(/^(tom|key|tonalidade)/), cat: find(/^(categoria|tipo|estilo|cat)/), bpm: find(/^(bpm|andamento|tempo)/), media: find(/(link|youtube|spotify|url|ouvir)/) };
      rows = rows.slice(1);
    } else if (rows[0].length === 1) cols = { title: 0, key: -1, cat: -1, bpm: -1, media: -1 };
    const known = new Set(S.songs.map((s) => norm(s.title)));
    const seen = new Set();
    return rows.map((r) => {
      const get = (k) => (cols[k] >= 0 ? (r[cols[k]] || '').trim() : '');
      const title = get('title').replace(/\s+/g, ' ');
      const link = get('media');
      const item = { title, key: normKey(get('key')), cat: get('cat'), bpm: parseInt(get('bpm'), 10) || null, media: /^https?:\/\/\S+$/.test(link) ? link : '' };
      const n = norm(title);
      item.status = !title ? 'vazio' : known.has(n) ? 'existe' : seen.has(n) ? 'repetida' : 'nova';
      seen.add(n);
      return item;
    }).filter((x) => x.status !== 'vazio');
  }
  function importSongs() {
    const m = modal('Importar lista de músicas', `
      <p class="muted" style="margin:0">Escolha um arquivo do Excel (.xlsx) ou CSV, ou copie as linhas da planilha e cole abaixo. Colunas, nesta ordem ou com cabeçalho: <b>Título, Tom, Categoria, BPM, Link para ouvir</b>. Só o título é obrigatório. Também dá para colar só uma lista de nomes, um por linha.</p>
      <textarea id="im-text" class="mono" rows="8" placeholder="Título	Tom	Categoria	BPM	Link&#10;Bondade de Deus	G	Adoração	68	https://youtu.be/…&#10;Grande é o Senhor	D	Celebração	120"></textarea>
      <div class="toolbar"><label class="btn sm">${ic('upload', 'sm')} Escolher arquivo do Excel ou CSV<input type="file" id="im-file" accept=".xlsx,.xls,.csv,.tsv,.txt" hidden></label><span class="muted" style="font-size:13px">As cifras você cola depois, abrindo cada música.</span></div>
      <div class="field"><label for="im-cat">Categoria quando a linha não tiver</label><input id="im-cat" type="text" list="im-cats" value="Adoração" style="max-width:240px"><datalist id="im-cats">${cats().map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
      <div id="im-prev"></div>`,
    `<button class="btn" data-act="close">Cancelar</button><button class="btn primary" id="im-ok" disabled>Importar</button>`, { wide: true });
    const ta = m.querySelector('#im-text');
    let items = [];
    const upd = () => {
      items = parseSongList(ta.value);
      const fresh = items.filter((x) => x.status === 'nova');
      const lbl = { nova: '<span class="pill ok">Nova</span>', existe: '<span class="pill">Já cadastrada</span>', repetida: '<span class="pill">Repetida na lista</span>' };
      m.querySelector('#im-prev').innerHTML = items.length ? `<div class="card tscroll" style="max-height:300px"><table class="t"><thead><tr><th></th><th>Título</th><th>Tom</th><th>Categoria</th><th class="num">BPM</th><th>Link</th></tr></thead><tbody>
        ${items.map((x) => `<tr><td>${lbl[x.status]}</td><td class="cell-title">${esc(x.title)}</td><td>${x.key ? esc(x.key) : '<span class="muted">C</span>'}</td><td class="muted">${esc(x.cat || m.querySelector('#im-cat').value)}</td><td class="num muted">${x.bpm || ''}</td><td>${x.media ? 'Sim' : ''}</td></tr>`).join('')}
        </tbody></table></div>` : '';
      const b = m.querySelector('#im-ok');
      b.disabled = !fresh.length; b.textContent = fresh.length ? `Importar ${fresh.length} música${fresh.length > 1 ? 's' : ''}` : 'Importar';
    };
    ta.addEventListener('input', upd); m.querySelector('#im-cat').addEventListener('input', upd);
    m.querySelector('#im-file').addEventListener('change', async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      try { ta.value = rowsToText(await readFileRows(f)); upd(); } catch (err) { toast(errMsg(err)); }
      ev.target.value = '';
    });
    m.querySelector('#im-ok').addEventListener('click', async (ev) => {
      const def = m.querySelector('#im-cat').value.trim() || 'Adoração';
      const rows = items.filter((x) => x.status === 'nova').map((x) => ({ title: x.title.slice(0, 120), key: x.key || 'C', cat: (x.cat || def).slice(0, 40), bpm: x.bpm ? Math.min(300, Math.max(20, x.bpm)) : 80, sig: '4/4', chart: '', media_url: x.media || null }));
      const btn = ev.currentTarget; btn.disabled = true;
      try {
        for (let i = 0; i < rows.length; i += 200) await must(sb.from('songs').insert(rows.slice(i, i + 200)));
        closeModal(); toast(`${rows.length} música${rows.length > 1 ? 's importadas' : ' importada'}. Abra cada uma para colar a cifra.`);
        songCat = ''; await reload(); location.hash = '#/musicas';
      } catch (err) { btn.disabled = false; modalError(err); }
    });
  }

  /* ---------------- Importar escalas de uma planilha ---------------- */
  const COLS = [
    [/^(data|dia|date)/, 'date'], [/^(hora|horario)/, 'time'], [/^(culto|evento|titulo|reuniao|tipo)/, 'title'], [/^ensaio/, 'reh'],
    [/(ministr|dirigente|lider de louvor|ministracao)/, 'ministro'], [/(backing|vocal|^bv|^voz|^vozes|coral)/, 'bv'],
    [/^violao/, 'violao'], [/^guitarra/, 'guitarra'], [/^(teclado|piano|teclas)/, 'teclado'], [/^(baixo|contrabaixo)/, 'baixo'],
    [/^(bateria|batera|percussao)/, 'bateria'], [/^(som|audio|mesa|midia|sonoplast)/, 'som'], [/^(projec|datashow|slide|letra|telao)/, 'projecao'],
  ];
  function cellDate(v) {
    const t = String(v || '').trim();
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = t.match(/(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?/);
    if (!m) return null;
    const d = Number(m[1]), mo = Number(m[2]);
    if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
    let y = m[3] ? Number(m[3]) : new Date().getFullYear();
    if (y < 100) y += 2000;
    let out = `${y}-${pad(mo)}-${pad(d)}`;
    if (!m[3] && out < addDays(todayISO(), -60)) out = `${y + 1}-${pad(mo)}-${pad(d)}`;
    return out;
  }
  function cellTime(v) {
    const m = String(v || '').match(/(\d{1,2})\s*(?::|h)\s*(\d{2})?/i);
    if (!m || Number(m[1]) > 23) return null;
    return `${pad(Number(m[1]))}:${pad(Number(m[2] || 0))}`;
  }
  function matchPerson(name) {
    const q = norm(name);
    if (!q) return null;
    const eq = S.people.filter((p) => norm(p.name) === q); if (eq.length === 1) return eq[0];
    const st = S.people.filter((p) => norm(p.name).startsWith(q + ' ') || q.startsWith(norm(p.name) + ' ')); if (st.length === 1) return st[0];
    const fn = S.people.filter((p) => norm(p.name).split(' ')[0] === q.split(' ')[0]); if (fn.length === 1) return fn[0];
    const has = S.people.filter((p) => norm(p.name).includes(q)); if (has.length === 1) return has[0];
    return null;
  }
  function parseEscalas(rows, defTitle, defTime) {
    if (rows.length < 2) return { items: [], err: rows.length ? 'A planilha precisa de uma linha de cabeçalho (Data, Culto, Ministro…) e pelo menos uma linha de culto.' : '' };
    // acha a linha de cabeçalho (a primeira que tem uma coluna de data)
    const hi = rows.findIndex((r) => r.some((c) => /^(data|dia|date)/.test(norm(c))));
    if (hi < 0) return { items: [], err: 'Não achei a coluna “Data” no cabeçalho da planilha.' };
    const cols = rows[hi].map((c) => { const n = norm(c); const hit = COLS.find(([re]) => re.test(n)); return hit ? hit[1] : null; });
    if (!cols.some((c) => c && c !== 'date' && c !== 'time' && c !== 'title' && c !== 'reh')) return { items: [], err: 'Não reconheci nenhuma função no cabeçalho (Ministro, Backing vocal, Violão, Teclado, Bateria…).' };
    const items = [];
    rows.slice(hi + 1).forEach((r) => {
      const it = { date: null, time: null, title: '', reh: null, slots: [], missing: [] };
      let bv = 0;
      cols.forEach((k, ci) => {
        const v = (r[ci] || '').trim();
        if (!k || !v) return;
        if (k === 'date') { it.date = cellDate(v); if (!it.time && /\d{1,2}:\d{2}/.test(v.slice(10))) it.time = cellTime(v.slice(10)); }
        else if (k === 'time') it.time = cellTime(v);
        else if (k === 'title') it.title = v;
        else if (k === 'reh') it.reh = v;
        else {
          v.split(/\s*(?:,|\/|;|\be\b|&|\+)\s*/i).filter(Boolean).forEach((name) => {
            let rk = k;
            if (k === 'bv') { if (bv > 1) return; rk = bv ? 'bv2' : 'bv1'; bv++; }
            if (it.slots.some((x) => x.rk === rk)) return;
            const p = matchPerson(name);
            if (p) it.slots.push({ rk, p }); else it.missing.push(`${name} (${roleDef(rk).label})`);
          });
        }
      });
      if (!it.date) return;
      it.title = it.title || defTitle;
      it.time = it.time || defTime;
      if (it.reh) { const rd = cellDate(it.reh), rt = cellTime(it.reh.replace(/^\d{4}-\d{2}-\d{2}/, '').replace(/\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?/, '')); it.rDate = rd || (rt ? it.date : null); it.rTime = rt || '16:00'; }
      const same = S.events.filter((e) => e.date === it.date && norm(e.title) === norm(it.title));
      const sameDay = S.events.filter((e) => e.date === it.date);
      it.existing = same[0] || (sameDay.length === 1 && !cols.includes('title') ? sameDay[0] : null);
      items.push(it);
    });
    return { items, err: items.length ? '' : 'Não achei nenhuma linha com data válida (ex.: 21/12/2026).' };
  }
  function importEscalas() {
    const m = modal('Importar escalas de uma planilha', `
      <p class="muted" style="margin:0">Escolha o arquivo do Excel (.xlsx) ou CSV com a escala, ou copie as linhas da planilha e cole abaixo. Cada linha é um culto. A primeira linha precisa ter os nomes das colunas: <b>Data</b>, e se quiser <b>Horário</b> e <b>Culto</b>, mais uma coluna para cada função (<b>Ministro, Backing vocal, Violão, Guitarra, Teclado, Baixo, Bateria, Som, Projeção</b>). Os nomes das pessoas precisam ser parecidos com os do app; o primeiro nome basta quando não há outro igual.</p>
      <div class="toolbar"><label class="btn primary">${ic('upload', 'sm')} Escolher arquivo do Excel ou CSV<input type="file" id="ie-file" accept=".xlsx,.xls,.csv,.tsv,.txt" hidden></label><button type="button" class="btn" id="ie-model">Baixar planilha modelo</button><span class="muted" id="ie-name" style="font-size:13px"></span></div>
      <textarea id="ie-text" class="mono" rows="5" placeholder="Data	Horário	Culto	Ministro	Backing vocal	Violão	Teclado	Bateria&#10;21/12/2026	18:00	Culto de Adoração	Alan	Bia, Elisa	Gabi	Davi	Caio"></textarea>
      <div class="row2"><div class="field"><label for="ie-title">Culto, quando a linha não disser</label><select id="ie-title">${CULTOS.map((c) => `<option>${c}</option>`).join('')}</select></div><div class="field"><label for="ie-time">Horário, quando a linha não disser</label><input id="ie-time" type="time" value="18:00"></div></div>
      <div id="ie-prev"></div>`,
    `<button class="btn" data-act="close">Cancelar</button><button class="btn primary" id="ie-ok" disabled>Importar</button>`, { wide: true, noFocus: true });
    const ta = m.querySelector('#ie-text');
    let items = [];
    const upd = () => {
      const r = parseEscalas(textToRows(ta.value), m.querySelector('#ie-title').value, m.querySelector('#ie-time').value || '18:00');
      items = r.items;
      const miss = items.reduce((n, x) => n + x.missing.length, 0);
      m.querySelector('#ie-prev').innerHTML = r.err ? `<div class="note warn">${esc(r.err)}</div>` : items.length ? `
        ${miss ? `<div class="note warn" style="margin-bottom:10px">${miss} nome${miss > 1 ? 's' : ''} não ${miss > 1 ? 'foram encontrados' : 'foi encontrado'} na equipe e ${miss > 1 ? 'ficarão' : 'ficará'} de fora. Confira a grafia ou cadastre a pessoa e importe de novo.</div>` : ''}
        <div class="card tscroll" style="max-height:340px"><table class="t"><thead><tr><th></th><th>Data</th><th>Culto</th><th>Equipe</th><th>Não encontrados</th></tr></thead><tbody>
        ${items.map((x) => `<tr><td>${x.existing ? '<span class="pill">Atualiza culto existente</span>' : '<span class="pill ok">Culto novo</span>'}</td><td><b>${fmtShort(x.date)}</b> <span class="muted">${esc(x.time)}</span></td><td>${esc(x.title)}</td>
          <td style="font-size:13px">${x.slots.map((s) => `${esc(roleDef(s.rk).label)}: <b>${esc(first(s.p))}</b>${unavailOf(s.p.id, x.date) ? ' <span class="pill bad">indisponível</span>' : ''}`).join(' · ') || '<span class="muted">ninguém</span>'}</td>
          <td style="font-size:13px;color:var(--danger)">${esc(x.missing.join(', '))}</td></tr>`).join('')}
        </tbody></table></div>` : '';
      const b = m.querySelector('#ie-ok');
      const nNew = items.filter((x) => !x.existing).length, nUp = items.length - nNew;
      b.disabled = !items.length;
      b.textContent = items.length ? [nNew ? `Criar ${nNew} culto${nNew > 1 ? 's' : ''}` : '', nUp ? `atualizar ${nUp}` : ''].filter(Boolean).join(' e ').replace(/^a/, 'A') : 'Importar';
    };
    ta.addEventListener('input', upd); m.querySelector('#ie-title').addEventListener('change', upd); m.querySelector('#ie-time').addEventListener('input', upd);
    m.querySelector('#ie-file').addEventListener('change', async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      try { ta.value = rowsToText(await readFileRows(f)); m.querySelector('#ie-name').textContent = f.name; upd(); } catch (err) { toast(errMsg(err)); }
      ev.target.value = '';
    });
    m.querySelector('#ie-model').addEventListener('click', () => {
      const sun = (n) => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7) + 7 * n); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
      const names = (sk, i) => { const ps = S.people.filter((p) => p.skills.includes(sk)); return ps.length ? first(ps[i % ps.length]) : ''; };
      downloadCsv('escala-modelo.csv', [
        ['Data', 'Horário', 'Culto', 'Ministro', 'Backing vocal', 'Violão', 'Guitarra', 'Teclado', 'Baixo', 'Bateria', 'Som', 'Projeção'],
        ...[0, 1].map((i) => [sun(i), '18:00', 'Culto de Adoração', names('ministro', i), [names('vocal', i), names('vocal', i + 1)].filter((x, k, a) => x && a.indexOf(x) === k).join(', '), names('violao', i), names('guitarra', i), names('teclado', i), names('baixo', i), names('bateria', i), names('som', i), names('projecao', i)]),
      ]);
    });
    m.querySelector('#ie-ok').addEventListener('click', async (ev) => {
      const btn = ev.currentTarget; btn.disabled = true;
      let made = 0, upd2 = 0;
      try {
        for (const x of items) {
          let id = x.existing && x.existing.id;
          if (!id) {
            const r = await must(sb.from('events').insert({ title: x.title, date: x.date, time: x.time, rehearsal_date: x.rDate || null, rehearsal_time: x.rDate ? x.rTime : null }).select('id').single());
            id = r.data.id; made++;
          } else upd2++;
          // quem já estava na mesma função continua com a confirmação que tinha
          const slots = x.existing ? x.slots.filter((s) => x.existing.team[s.rk].pid !== s.p.id) : x.slots;
          if (slots.length) {
            await must(sb.from('assignments').upsert(slots.map((s) => ({ event_id: id, role_key: s.rk, member_id: s.p.id, status: unavailOf(s.p.id, x.date) ? 'indisponivel' : 'pendente' })), { onConflict: 'event_id,role_key' }));
            if (x.existing && x.existing.published) slots.forEach((s) => notify('escalado', { event_id: id, member_id: s.p.id }));
          }
        }
        closeModal();
        toast(`Escala importada: ${made} culto${made === 1 ? '' : 's'} novo${made === 1 ? '' : 's'}${upd2 ? `, ${upd2} atualizado${upd2 > 1 ? 's' : ''}` : ''}. Confira e publique.`);
        month = new Date(parse(items[0].date).getFullYear(), parse(items[0].date).getMonth(), 1);
        await reload(); location.hash = '#/escalas';
      } catch (err) { btn.disabled = false; modalError(err); await reload(); }
    });
  }

  /* ---------------- Avisos ---------------- */
  function viewAvisos() {
    return `<div class="head"><div class="grow"><h1>Avisos</h1><div class="sub">O que você publicar aqui aparece no mural do app, e quem ativou as notificações recebe no celular.</div></div></div>
      <div class="card"><div class="cb" style="display:grid;gap:10px">
        <textarea id="nv-text" rows="4" maxlength="1000" placeholder="Ex.: Ensaio geral no sábado às 16h. Tragam as cifras da Santa Ceia."></textarea>
        <div class="toolbar"><span class="muted" style="font-size:13px">Publicado como ${esc(me().name)}</span><span style="flex:1"></span><button class="btn primary" data-act="postNotice">${ic('send', 'sm')} Publicar no mural</button></div>
      </div></div>
      <div class="card">${S.notices.map((n) => `<div class="notice"><div class="txt">${esc(n.text)}<div class="meta">${esc(n.author)} · ${ago(n.at)} · ${new Date(n.at).toLocaleDateString('pt-BR')}</div></div><button class="btn icon danger" data-act="delNotice" data-id="${n.id}" aria-label="Apagar aviso">${ic('trash', 'sm')}</button></div>`).join('') || '<div class="empty">Nenhum aviso no mural.</div>'}</div>`;
  }

  /* ---------------- Equipe ---------------- */
  const appUrl = () => new URL('../', location.href).href;
  const inviteText = (code) => `Você foi convidado(a) para o app do Louvor ICVJ, onde ficam as escalas e cifras do ministério.\n\n1. Abra ${appUrl()}\n2. Toque em "Criar conta"\n3. Use o código do ministério: ${code}\n\nNo celular, use "Adicionar à tela inicial" para instalar.`;
  async function ensureCode() {
    if (inviteCode) return inviteCode;
    const { data, error } = await sb.rpc('get_invite_code');
    if (error) throw error;
    inviteCode = data; return data;
  }
  // junta períodos de indisponibilidade que se sobrepõem, por pessoa (só o que ainda não passou)
  function unavailByPerson() {
    const t = todayISO(), out = {};
    S.unavail.filter((u) => u.to >= t).sort((a, b) => a.from.localeCompare(b.from)).forEach((u) => {
      const list = out[u.pid] || (out[u.pid] = []);
      const last = list[list.length - 1];
      if (last && u.from <= addDays(last.to, 1)) { if (u.to > last.to) last.to = u.to; if (u.reason && !last.reasons.includes(u.reason)) last.reasons.push(u.reason); }
      else list.push({ from: u.from, to: u.to, reasons: u.reason ? [u.reason] : [] });
    });
    return out;
  }
  const rangeTxt = (r) => (r.from === r.to ? fmtShort(r.from) : `${fmtShort(r.from)} a ${fmtShort(r.to)}`);
  function viewEquipe() {
    if (!inviteCode) after.push(() => ensureCode().then(() => { const el = document.getElementById('inv-code'); if (el) el.textContent = inviteCode; }).catch(() => {}));
    const t = todayISO(), ym = t.slice(0, 7);
    const un = unavailByPerson();
    const people = S.people.slice().sort((a, b) => (b.leader - a.leader) || (b.sched - a.sched) || a.name.localeCompare(b.name, 'pt'));
    const level = (p) => (p.leader ? 'admin' : p.sched ? 'sched' : 'membro');
    const coverage = SKILLS.map(([k, l]) => { const ps = S.people.filter((p) => p.skills.includes(k)); return `<div class="cov ${ps.length ? '' : 'none'}" title="${esc(ps.map((p) => p.name).join(', ') || 'Ninguém')}"><b>${ps.length}</b><span>${l}</span></div>`; }).join('');
    const card = (p) => {
      const me0 = p.id === session.user.id, lv = level(p), u = un[p.id] || [];
      const now = u.find((r) => r.from <= t && t <= r.to);
      const n = S.events.filter((e) => e.date.slice(0, 7) === ym && Object.values(e.team).some((x) => x.pid === p.id)).length;
      return `<div class="pcard">
        <div class="ptop">${avatar(p)}<div class="grow"><div class="pn">${esc(p.name)}${me0 ? ' <span class="muted" style="font-weight:400">(você)</span>' : ''}</div>
          <div class="muted" style="font-size:12px">${n} escala${n === 1 ? '' : 's'} em ${MOL[parse(t).getMonth()].toLowerCase()}${now ? ` · <span style="color:var(--danger)">indisponível até ${fmtShort(now.to)}</span>` : ''}</div></div>
          <span class="lvl ${lv}">${lv === 'admin' ? 'Administrador' : lv === 'sched' ? 'Monta escala' : 'Membro'}</span></div>
        <div><div class="lbl" style="margin-bottom:6px">Funções</div><div class="chips">${SKILLS.map(([k, l]) => { const on = p.skills.includes(k); return `<button class="skill ${on ? 'on' : ''}" data-act="skill" data-id="${p.id}" data-skill="${k}" aria-pressed="${on}">${on ? ic('check', 'sm') : ''}${l}</button>`; }).join('')}</div></div>
        <div><div class="lbl" style="margin-bottom:6px">Permissão</div>
          <div class="seg perm" role="radiogroup" aria-label="Permissão de ${esc(p.name)}">${[['membro', 'Membro'], ['sched', 'Monta escala'], ['admin', 'Administrador']].map(([k, l]) => `<button role="radio" aria-checked="${lv === k}" class="${lv === k ? 'on' : ''}" data-act="perm" data-id="${p.id}" data-v="${k}" ${me0 ? 'disabled title="Você não pode mudar a sua própria permissão"' : ''}>${l}</button>`).join('')}</div></div>
        ${me0 ? '' : `<div class="pfoot"><button class="btn sm" data-act="tempPw" data-id="${p.id}">Senha temporária</button><button class="btn sm danger" data-act="rmMember" data-id="${p.id}">Remover</button></div>`}
      </div>`;
    };
    const unRows = Object.keys(un).map((pid) => ({ p: person(pid), rs: un[pid] })).filter((x) => x.p).sort((a, b) => a.rs[0].from.localeCompare(b.rs[0].from));
    return `<div class="head"><div class="grow"><h1>Equipe</h1><div class="sub">${S.people.length} pessoa${S.people.length === 1 ? '' : 's'} no ministério. Clique nas funções para marcar o que cada um faz: é isso que aparece primeiro ao montar a escala.</div></div></div>
      <div class="card"><div class="ch"><h2>Quem faz o quê</h2><span class="muted" style="font-size:12px">pessoas por função · passe o mouse para ver os nomes</span></div><div class="cb"><div class="covs">${coverage}</div></div></div>
      <div class="grid g2">
        <div class="card"><div class="ch"><h2>Convidar pessoas</h2></div><div class="cb" style="display:grid;gap:10px">
          <div class="muted">Cada pessoa cria a própria conta no app com este código:</div>
          <div class="code" id="inv-code">${inviteCode ? esc(inviteCode) : '······'}</div>
          <div class="toolbar"><button class="btn primary" data-act="copyInvite">${ic('copy', 'sm')} Copiar convite para o WhatsApp</button><button class="btn" data-act="newCode">Gerar outro código</button></div>
        </div></div>
        <div class="card"><div class="ch"><h2>Indisponíveis</h2><span class="muted" style="font-size:12px">de hoje em diante, marcado por cada um no app</span></div>
          ${unRows.length ? `<div class="tscroll" style="max-height:240px"><table class="t"><tbody>${unRows.map((x) => `<tr><td style="width:40%"><span class="person">${avatar(x.p)}<b>${esc(x.p.name)}</b></span></td><td>${x.rs.map((r) => `<div>${rangeTxt(r)}${r.from <= t ? ' <span class="pill bad">agora</span>' : ''}${r.reasons.length ? ` <span class="muted">· ${esc(r.reasons.join(', '))}</span>` : ''}</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Ninguém marcou indisponibilidade.</div>'}
        </div>
      </div>
      <div class="pcards">${people.map(card).join('')}</div>
      <p class="muted" style="margin:0;font-size:13px"><b>Membro</b>: vê tudo, confirma a própria escala e marca quando não pode. <b>Monta escala</b>: cria cultos, escala a equipe e publica. <b>Administrador</b>: faz tudo, inclusive avisos, equipe e o repertório de qualquer ministro. Quem tem a função <b>Ministro(a)</b> cuida do próprio repertório e das músicas dos cultos em que ministra.</p>`;
  }

  /* ---------------- Ações ---------------- */
  const A = {
    close: closeModal,
    // Mostrar ou ocultar a senha (botão de olho no campo)
    pwEye: (el) => {
      const inp = document.getElementById(el.dataset.for); if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      el.setAttribute('aria-pressed', String(show)); el.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
      el.innerHTML = ic(show ? 'eyeoff' : 'eye', 'sm'); inp.focus();
    },
    logout: async () => { await sb.auth.signOut(); },
    month: (el) => { const d = Number(el.dataset.d); const n = new Date(); month = d ? new Date(month.getFullYear(), month.getMonth() + d, 1) : new Date(n.getFullYear(), n.getMonth(), 1); render(); },
    newEvent: () => eventForm(null),
    goMonth: (el) => { const [y, m] = el.dataset.ym.split('-').map(Number); month = new Date(y, m - 1, 1); render(); },
    vista: (el) => { vista = el.dataset.v; try { localStorage.setItem('painel-vista', vista); } catch (e) { /* ok */ } render(); },
    editEvent: (el) => eventForm(event(el.dataset.ev)),
    bulkEvents,
    importEscalas,
    delEvent: (el) => {
      const e = event(el.dataset.ev);
      confirmBox(`Excluir “${e.title}”?`, `${fmtLong(e.date)}. A escala e o repertório deste culto serão apagados para todos.`, 'Excluir', async () => {
        if (await act(() => must(sb.from('events').delete().eq('id', e.id)), 'Culto excluído.')) location.hash = '#/escalas';
      });
    },
    publish: (el) => {
      const e = event(el.dataset.ev);
      if (!filled(e)) { toast('Escale pelo menos uma pessoa antes de publicar.'); return; }
      act(() => must(sb.from('events').update({ published: true }).eq('id', e.id)), 'Escala publicada. A equipe foi avisada.').then((ok) => { if (ok) notify('publicada', { event_id: e.id }); });
    },
    unpublish: (el) => act(() => must(sb.from('events').update({ published: false }).eq('id', el.dataset.ev)), 'A escala voltou para rascunho e saiu da vista da equipe.'),
    publishMonth: () => {
      const ym = iso(month).slice(0, 7);
      const ds = S.events.filter((e) => e.date.slice(0, 7) === ym && !e.published && e.date >= todayISO());
      const ready = ds.filter(filled), empty = ds.length - ready.length;
      if (!ready.length) { toast('Escale pelo menos uma pessoa nos cultos antes de publicar.'); return; }
      confirmBox(`Publicar ${ready.length} escala${ready.length > 1 ? 's' : ''}?`, `${ready.map((e) => fmtShort(e.date)).join(', ')}. Cada pessoa escalada recebe uma notificação.${empty ? ` ${empty} culto${empty > 1 ? 's' : ''} sem ninguém ${empty > 1 ? 'ficam' : 'fica'} como rascunho.` : ''}`, 'Publicar', async () => {
        await act(async () => { for (const e of ready) { await must(sb.from('events').update({ published: true }).eq('id', e.id)); notify('publicada', { event_id: e.id }); } }, 'Escalas publicadas.');
      }, false);
    },
    autofill: () => {
      const ym = iso(month).slice(0, 7);
      runAutofill(S.events.filter((e) => e.date.slice(0, 7) === ym && !e.published && e.date >= todayISO()));
    },
    autofillOne: (el) => runAutofill([event(el.dataset.ev)]),
    setAdd: (el) => {
      const e = event(el.dataset.ev), sid = document.getElementById('sa-song').value;
      if (!sid) { toast('Escolha uma música.'); return; }
      saveSetlist(e, e.setlist.concat({ songId: sid, key: document.getElementById('sa-key').value, lead: document.getElementById('sa-lead').value }), 'Música adicionada.');
    },
    setRm: (el) => { const e = event(el.dataset.ev); const l = e.setlist.slice(); l.splice(Number(el.dataset.i), 1); saveSetlist(e, l); },
    setMove: (el) => {
      const e = event(el.dataset.ev), i = Number(el.dataset.i), j = i + Number(el.dataset.d);
      const l = e.setlist.slice(); [l[i], l[j]] = [l[j], l[i]]; saveSetlist(e, l);
    },
    newSong: () => songForm(null),
    ccHelp: () => ccHelp(),
    editSong: (el) => songForm(song(el.dataset.song)),
    importSongs,
    delSong: (el) => {
      const s = song(el.dataset.song);
      const usedIn = S.events.filter((e) => e.date >= todayISO() && e.setlist.some((x) => x.songId === s.id));
      confirmBox(`Remover “${s.title}”?`, usedIn.length ? `Ela está em ${usedIn.length} escala(s) futura(s) e sairá delas também.` : 'A música e a cifra serão apagadas para todos.', 'Remover', async () => {
        await act(async () => {
          for (const e of usedIn) await must(sb.from('events').update({ setlist: e.setlist.filter((x) => x.songId !== s.id) }).eq('id', e.id));
          await must(sb.from('songs').delete().eq('id', s.id));
        }, 'Música removida.');
      });
    },
    postNotice: async (el) => {
      const ta = document.getElementById('nv-text'), t = ta.value.trim();
      if (!t) { toast('Escreva o aviso.'); ta.focus(); return; }
      el.disabled = true;
      ta.blur();
      if (await act(() => must(sb.from('notices').insert({ text: t, author_name: me().name })), 'Aviso publicado no mural.')) notify('aviso', { text: t });
      else el.disabled = false;
    },
    delNotice: (el) => confirmBox('Apagar aviso?', 'Ele sai do mural do app para todos.', 'Apagar', () => act(() => must(sb.from('notices').delete().eq('id', el.dataset.id)), 'Aviso apagado.')),
    skill: (el) => {
      const p = person(el.dataset.id), k = el.dataset.skill;
      const skills = p.skills.includes(k) ? p.skills.filter((x) => x !== k) : p.skills.concat(k);
      act(() => must(sb.from('members').update({ skills }).eq('id', p.id)));
    },
    songFlt: (el) => { songFlt = el.dataset.v; render(); },
    songClear: () => { songFlt = ''; songCat = ''; songQ = ''; render(); },
    perm: (el) => {
      const p = person(el.dataset.id), v = el.dataset.v;
      const cur = p.leader ? 'admin' : p.sched ? 'sched' : 'membro';
      if (v === cur) return;
      const go = () => act(async () => {
        const { error } = await sb.from('members').update({ is_leader: v === 'admin', can_schedule: v !== 'membro' }).eq('id', p.id);
        if (!error) return;
        // banco ainda sem a coluna can_schedule (migração da hierarquia não aplicada)
        if (/can_schedule/i.test(error.message || '') && v !== 'sched') return must(sb.from('members').update({ is_leader: v === 'admin' }).eq('id', p.id));
        if (/can_schedule/i.test(error.message || '')) throw new Error('"Monta escala" só funciona depois de atualizar o banco (arquivo supabase/migrations/20261216_hierarquia.sql).');
        throw error;
      },
        v === 'admin' ? `${first(p)} agora é administrador.` : v === 'sched' ? `${first(p)} agora monta escala.` : `${first(p)} agora é membro.`);
      if (v === 'admin') confirmBox(`Tornar ${first(p)} administrador?`, 'Administrador faz tudo no ministério: escalas, avisos, equipe, senhas e remover pessoas.', 'Tornar administrador', go, false);
      else go();
    },
    copyInvite: async () => { try { copyText(inviteText(await ensureCode()), 'Convite copiado. Cole no grupo do louvor.'); } catch (e) { toast(errMsg(e)); } },
    newCode: () => confirmBox('Gerar outro código?', 'O código atual para de funcionar. Quem já tem conta continua entrando normalmente.', 'Gerar', async () => {
      const { data, error } = await sb.rpc('new_invite_code');
      if (error) { toast(errMsg(error)); return; }
      inviteCode = data; render(); toast('Novo código gerado.');
    }, false),
    tempPw: async (el) => {
      const p = person(el.dataset.id);
      confirmBox(`Gerar senha temporária para ${first(p)}?`, 'A senha atual dessa pessoa deixa de funcionar.', 'Gerar senha', async () => {
        try {
          const d = await callConta({ action: 'senha_temporaria', member_id: p.id });
          modal(`Nova senha de ${first(p)}`, `<div class="code">${esc(d.password)}</div><p style="margin:0">Envie para a pessoa entrar com o e-mail <b>${esc(d.email || '')}</b> e depois trocar a senha no Perfil do app.</p>`, `<button class="btn primary" data-act="close">Pronto</button>`, { noFocus: true });
        } catch (e) { toast(errMsg(e)); }
      }, false);
    },
    rmMember: (el) => {
      const p = person(el.dataset.id);
      confirmBox(`Remover ${p.name} do ministério?`, 'A conta é apagada e a pessoa sai de todas as escalas. Não dá para desfazer.', 'Remover', async () => {
        try { await callConta({ action: 'remover', member_id: p.id }); toast('Membro removido.'); await reload(); } catch (e) { toast(errMsg(e)); }
      });
    },
  };
  function runAutofill(evs) {
    const plan = [];
    evs.forEach((e) => {
      const taken = new Set(Object.values(e.team).map((t) => t.pid).filter(Boolean));
      ROLES.forEach((r) => {
        if (e.team[r.key].pid) return;
        const p = suggestFor(e, r, taken);
        if (p) { taken.add(p.id); plan.push({ e, r, p }); e.team[r.key] = { pid: p.id, status: 'pendente' }; } // conta para o próximo culto
      });
    });
    if (!plan.length) { toast('Não encontrei ninguém disponível com essas funções. Marque as funções das pessoas em Equipe.'); reload(); return; }
    reload().then(() => {
      confirmBox(`Preencher ${plan.length} vaga${plan.length > 1 ? 's' : ''}?`, `Sugestão por quem tem a função, está disponível e serviu menos no mês:<br><br>${plan.slice(0, 14).map((x) => `${fmtShort(x.e.date)} · ${esc(x.r.label)}: <b>${esc(x.p.name)}</b>`).join('<br>')}${plan.length > 14 ? '<br>…' : ''}<br><br>Você pode trocar qualquer um depois na grade.`, 'Preencher', async () => {
        await act(async () => { for (const x of plan) await must(sb.from('assignments').upsert({ event_id: x.e.id, role_key: x.r.key, member_id: x.p.id, status: 'pendente' }, { onConflict: 'event_id,role_key' })); }, 'Vagas preenchidas. Confira e publique.');
      }, false);
    });
  }

  document.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-stop]')) return;
    const a = ev.target.closest('[data-act]');
    if (a && A[a.dataset.act]) { ev.preventDefault(); A[a.dataset.act](a, ev); return; }
    const g = ev.target.closest('[data-go]');
    if (g) location.hash = g.dataset.go;
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset.assign) { assign(t.dataset.assign, t.dataset.role, t.value || null); return; }
    if (t.dataset.sched) {
      const p = person(t.dataset.sched), v = t.checked;
      act(() => must(sb.from('members').update({ can_schedule: v }).eq('id', p.id)), v ? `${first(p)} agora pode montar escala.` : `${first(p)} não monta mais escala.`);
      return;
    }
    if (t.dataset.leader) {
      const p = person(t.dataset.leader), v = t.checked;
      act(() => must(sb.from('members').update({ is_leader: v }).eq('id', p.id)), v ? `${first(p)} agora é administrador.` : `${first(p)} deixou de ser administrador.`);
      return;
    }
    if (t.dataset.setkey || t.dataset.setlead) {
      const e = event(t.dataset.ev), i = Number(t.dataset.setkey || t.dataset.setlead);
      const l = e.setlist.map((x) => Object.assign({}, x));
      if (t.dataset.setkey) l[i].key = t.value; else l[i].lead = t.value;
      saveSetlist(e, l);
      return;
    }
    if (t.id === 'sa-song' || t.id === 'sa-lead') {
      const s = song(document.getElementById('sa-song').value);
      if (s) document.getElementById('sa-key').value = repKey(document.getElementById('sa-lead').value, s.id) || s.key;
      return;
    }
    if (t.id === 'song-cat') { songCat = t.value; render(); }
    if (t.id === 'song-sort') { songSort = t.value; render(); }
  });
  document.addEventListener('input', (ev) => {
    if (ev.target.id === 'song-q') {
      songQ = ev.target.value;
      const pos = ev.target.selectionStart;
      render();
      const el = document.getElementById('song-q'); el.focus(); el.setSelectionRange(pos, pos);
    }
  });
  document.addEventListener('focusout', () => { setTimeout(() => { if (dirty && !busy()) render(); }, 0); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && $modal.firstChild) closeModal(); });
  window.addEventListener('hashchange', () => { closeModal(); render(); });

  /* ---------------- Sessão e tempo real ---------------- */
  let channel = null, rtTimer = null;
  function subscribe() {
    if (channel) return;
    channel = sb.channel('painel').on('postgres_changes', { event: '*', schema: 'public' }, () => { clearTimeout(rtTimer); rtTimer = setTimeout(reload, 600); }).subscribe();
  }
  async function onSession(s) {
    const was = session && session.user.id;
    session = s;
    if (!s) { S = null; inviteCode = null; if (channel) { sb.removeChannel(channel); channel = null; } render(); return; }
    if (was === s.user.id && S) return;
    try { await fetchAll(); } catch (e) { toast(errMsg(e)); }
    render();
    if (canSched) subscribe();
  }
  sb.auth.onAuthStateChange((evt, s) => { setTimeout(() => onSession(s), 0); });
  sb.auth.getSession().then(({ data }) => onSession(data.session));
})();
