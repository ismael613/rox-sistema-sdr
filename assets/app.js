import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import * as d3 from 'https://cdn.jsdelivr.net/npm/d3@7/+esm';

// ---------------------------------------------------------------------------
// Configuração e estado
// ---------------------------------------------------------------------------
const cfg = window.ROX_CONFIG || {};
const sb = cfg.supabaseUrl && cfg.supabaseAnonKey ? createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const S = {
  user: null, papel: 'leitor',
  dias: [], ag: [], equipe: [], config: { meta_closer: 5, super_closer: 7 }, permitidos: [],
  f: { mes: '', dia: '', cap: '', fun: '' },
  M: null,
};

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------
const fmtDate = d3.utcFormat('%d/%m');
const parseDate = d3.utcParse('%Y-%m-%d');
const r1 = (v) => Math.round(v * 10) / 10;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
function fmt(v, kind) {
  if (v === null || v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return '—';
  if (kind === 'date') { const d = parseDate(String(v)); return d ? fmtDate(d) : String(v); }
  if (kind === 'pct') return Math.round(Number(v)) + '%';
  if (kind === 'dec1') return r1(Number(v)).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  if (kind === 'int') return Math.round(Number(v)).toLocaleString('pt-BR');
  return String(v);
}
function toneClass(kind, v, row) {
  if (!Number.isFinite(v)) return '';
  if (kind === 'meta') return v >= 100 ? 'is-ok' : v >= 70 ? 'is-warn' : 'is-bad';
  if (kind === 'vagas') return v > 0 ? 'is-bad' : 'is-ok';
  if (kind === 'ocio') return v <= 0 ? 'is-ok' : v <= 30 ? 'is-warn' : 'is-bad';
  if (kind === 'agend' && row && row.meta) return v >= row.meta ? 'is-ok' : v >= row.meta * 0.7 ? 'is-warn' : 'is-bad';
  return '';
}
const norm = (s) => [...String(s).normalize('NFD')].filter((ch) => ch.charCodeAt(0) < 128).join('').toLowerCase().trim();
const slug = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'pessoa';
const pad = (n) => String(n).padStart(2, '0');
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const showMsg = (attr, k) => $$(`[${attr}]`).forEach((p) => { p.hidden = p.getAttribute(attr) !== k; });

// ---------------------------------------------------------------------------
// Cálculos
// ---------------------------------------------------------------------------
function agrega(dias, rotulo, time) {
  const soma = (k) => dias.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const leads = soma('leads'), mql = soma('mql'), ag = soma('agendados'), meta = soma('meta'), sup = soma('super_meta'), clos = soma('closers'), vagas = soma('vagas_ociosas');
  const n = dias.length;
  return {
    rotulo, dias: n, leads, mql, nao_mql: Math.max(0, leads - mql), pct_mql: pct(mql, leads),
    agendados: ag, meta, super_meta: sup, pct_meta: pct(ag, meta), pct_super: pct(ag, sup),
    vagas_ociosas: vagas, ociosidade: pct(vagas, meta), conv_mql: pct(ag, mql),
    media_leads: n ? r1(leads / n) : null, media_agend: n ? r1(ag / n) : null,
    media_sdr_dia: n && time.sdrs ? r1(ag / n / time.sdrs) : null,
    por_closer_dia: clos ? r1(ag / clos) : null,
    meta_sdr_mes: time.sdrs && meta ? r1(meta / time.sdrs) : null,
  };
}

function compute() {
  const ativos = S.equipe.filter((p) => p.ativo);
  const closers = ativos.filter((p) => p.papel === 'closer').length;
  const sdrs = ativos.filter((p) => p.papel === 'sdr').length;
  const mc = Number(S.config.meta_closer) || 5, sc = Number(S.config.super_closer) || 7;
  const time = {
    closers, sdrs, meta_closer: mc, super_closer: sc, meta: closers * mc, super_meta: closers * sc,
    meta_sdr: sdrs ? r1((closers * mc) / sdrs) : null, super_sdr: sdrs ? r1((closers * sc) / sdrs) : null,
  };

  const by = new Map();
  const get = (d) => { if (!by.has(d)) by.set(d, { data: d, leads: 0, mql: 0, agendados: 0, closers: null }); return by.get(d); };
  for (const r of S.dias) { const o = get(r.data); o.leads = Number(r.leads) || 0; o.mql = Number(r.mql) || 0; o.closers = Number(r.closers) || null; }
  for (const a of S.ag) get(a.data).agendados += Number(a.qtd) || 0;
  const resumo = [...by.values()].sort((a, b) => (a.data < b.data ? -1 : 1)).map((o) => {
    const c = o.closers || closers, meta = c * mc, sup = c * sc;
    return {
      data: o.data, leads: o.leads, mql: o.mql, nao_mql: Math.max(0, o.leads - o.mql), pct_mql: pct(o.mql, o.leads),
      agendados: o.agendados, closers: c, meta, super_meta: sup, pct_meta: pct(o.agendados, meta), pct_super: pct(o.agendados, sup),
      vagas_ociosas: Math.max(0, meta - o.agendados), vagas_ate_super: Math.max(0, sup - o.agendados),
      ociosidade: pct(Math.max(0, meta - o.agendados), meta), por_closer: c ? r1(o.agendados / c) : null, conv_mql: pct(o.agendados, o.mql),
    };
  });

  const meses = [...new Set(resumo.map((r) => r.data.slice(0, 7)))].sort();
  const mes = meses.includes(S.f.mes) ? S.f.mes : (meses[meses.length - 1] || '');
  const doMes = resumo.filter((r) => r.data.slice(0, 7) === mes);
  const ultimo = doMes.find((r) => r.data === S.f.dia) || doMes[doMes.length - 1] || null;
  const rotuloMes = mes ? `${MESES[Number(mes.slice(5)) - 1]} de ${mes.slice(0, 4)}` : '';
  const mesAgg = doMes.length ? agrega(doMes, rotuloMes, time) : null;

  const escopo = (dia) => {
    const r = dia ? doMes.find((x) => x.data === dia) : null;
    return { r, rotulo: r ? `dia ${fmt(r.data, 'date')}` : `mês de ${rotuloMes}${dia ? ' (o dia escolhido não tem registro)' : ''}` };
  };
  let cap = null, fun = null;
  if (mesAgg) {
    const c = escopo(S.f.cap), s = c.r || mesAgg;
    cap = { rotulo: c.rotulo, agendados: s.agendados, meta: s.meta, super_meta: s.super_meta, por_closer: c.r ? c.r.por_closer : mesAgg.por_closer_dia, vagas_ociosas: s.vagas_ociosas };
    const f = escopo(S.f.fun), t = f.r || mesAgg;
    const conv = mesAgg.mql ? mesAgg.agendados / mesAgg.mql : 0, tx = mesAgg.leads ? mesAgg.mql / mesAgg.leads : 0;
    const mqlNec = conv ? Math.ceil(t.meta / conv) : null;
    fun = { rotulo: f.rotulo, leads: t.leads, mql: t.mql, agendados: t.agendados, meta: t.meta, mql_nec: mqlNec, leads_nec: mqlNec && tx ? Math.ceil(mqlNec / tx) : null };
  }

  // Médias de todos os dias (plano)
  let periodo = null;
  if (resumo.length) {
    const n = resumo.length;
    const soma = (k) => resumo.reduce((s, r) => s + (Number(r[k]) || 0), 0);
    const leads = soma('leads'), mql = soma('mql'), ag = soma('agendados');
    const conv = mql ? ag / mql : 0, tx = leads ? mql / leads : 0;
    const mL = leads / n, mQ = mql / n, mA = ag / n;
    const nM = conv ? Math.ceil(time.meta / conv) : null, nS = conv ? Math.ceil(time.super_meta / conv) : null;
    periodo = {
      dias: n, media_leads: r1(mL), media_mql: r1(mQ), media_agend_sdr: sdrs ? r1(mA / sdrs) : null,
      conv_mql: Math.round(conv * 100), pct_mql: Math.round(tx * 100),
      mql_nec_meta: nM, mql_nec_super: nS,
      leads_nec_meta: nM && tx ? Math.ceil(nM / tx) : null, leads_nec_super: nS && tx ? Math.ceil(nS / tx) : null,
      gap_mql_meta: nM == null ? null : Math.max(0, Math.ceil(nM - mQ)),
      pct_mql_nec: nM && mL ? Math.ceil((nM / mL) * 100) : null,
      conv_nec: mQ ? Math.ceil((time.meta / mQ) * 100) : null,
    };
  }

  // Por SDR no mês
  const agMes = S.ag.filter((a) => a.data.slice(0, 7) === mes);
  const sdrAtivos = ativos.filter((p) => p.papel === 'sdr');
  const metaInd = sdrAtivos.length && mesAgg && mesAgg.meta ? r1(mesAgg.meta / sdrAtivos.length) : null;
  const porSdr = sdrAtivos.map((p) => {
    const total = agMes.filter((a) => norm(a.sdr) === norm(p.nome)).reduce((s, a) => s + (Number(a.qtd) || 0), 0);
    return { sdr: p.nome, total, meta_sdr: metaInd, pct_meta: metaInd ? pct(total, metaInd) : null };
  }).sort((a, b) => b.total - a.total || a.sdr.localeCompare(b.sdr));

  // Histórico acumulado
  let L = 0, Q = 0, A = 0, MT = 0, V = 0;
  const historico = doMes.map((r) => {
    L += r.leads; Q += r.mql; A += r.agendados; MT += r.meta; V += r.vagas_ociosas;
    return { data: r.data, agendados: r.agendados, leads_acum: L, mql_acum: Q, pct_mql_acum: pct(Q, L), agend_acum: A, meta_acum: MT, pct_meta_acum: pct(A, MT), vagas_acum: V, conv_acum: pct(A, Q) };
  });

  return { time, resumo, meses, doMes, ultimo, mes: mesAgg, mesKey: mes, cap, fun, periodo, porSdr, historico };
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
const statusColor = (d) => (d.super_meta && d.agendados >= d.super_meta ? 'var(--violet)' : d.meta && d.agendados >= d.meta ? 'var(--green)' : 'var(--orange)');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const note = (t) => el('p', 'note', t);

function render() {
  const M = compute();
  S.M = M;

  $$('[data-v]').forEach((node) => {
    const [obj, field] = node.dataset.v.split('.');
    const row = M[obj];
    const val = row ? row[field] : null;
    node.textContent = row ? fmt(val, node.dataset.f) : '—';
    node.classList.remove('is-ok', 'is-warn', 'is-bad');
    const t = row && node.dataset.tone ? toneClass(node.dataset.tone, Number(val), row) : '';
    if (t) node.classList.add(t);
  });

  const u = M.ultimo;
  const which = !u || !u.meta ? null : u.agendados >= u.super_meta ? 'super' : u.agendados >= u.meta ? 'meta' : 'abaixo';
  $$('[data-variant]').forEach((s) => { s.hidden = s.dataset.variant !== which; });

  const on = new Set();
  const p = M.periodo;
  if (p) {
    if (p.gap_mql_meta != null) on.add(p.gap_mql_meta > 0 ? 'vol-falta' : 'vol-ok');
    if (p.pct_mql_nec != null) on.add(p.pct_mql_nec <= 100 ? 'qual-ok' : 'qual-no');
    if (p.conv_nec != null) on.add(p.conv_nec <= 100 ? 'conv-ok' : 'conv-no');
  }
  $$('[data-pvar]').forEach((s) => { s.hidden = !on.has(s.dataset.pvar); });

  renderSelects(M);
  renderMiniDates(M);
  renderGauge(M.cap);
  renderBars(M);
  renderSdrBars(M.porSdr);
  renderChartAgend(M.resumo);
  renderChartLeads(M.resumo, M.periodo);
  renderHist(M.historico);
  renderTeam();
  renderAcessos();
  $$('#form-metas input').forEach((i) => { if (document.activeElement !== i) i.value = String(M.time[i.name] ?? ''); });
}

function renderSelects(M) {
  const sm = $('#sel-mes'), sd = $('#sel-dia');
  const meses = [...M.meses].reverse();
  sm.replaceChildren(...(meses.length ? meses.map((m) => new Option(`${MESES_CURTOS[Number(m.slice(5)) - 1]}/${m.slice(0, 4)}`, m)) : [new Option('—', '')]));
  sm.value = M.mesKey;
  const dias = [...M.doMes].reverse();
  sd.replaceChildren(...(dias.length ? dias.map((r, i) => new Option(fmt(r.data, 'date') + (i === 0 ? ' (mais recente)' : ''), r.data)) : [new Option('—', '')]));
  sd.value = M.ultimo ? M.ultimo.data : '';
}

function renderMiniDates(M) {
  $$('[data-filter]').forEach((inp) => {
    if (M.mesKey) {
      const [y, m] = M.mesKey.split('-').map(Number);
      inp.min = `${M.mesKey}-01`;
      inp.max = `${M.mesKey}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
    }
    const v = S.f[inp.dataset.filter] || '';
    if (document.activeElement !== inp) inp.value = v;
    inp.classList.toggle('on', !!v);
  });
}

function renderGauge(r) {
  const box = $('#gauge');
  if (!r || !r.meta) { box.replaceChildren(note('Nenhum dia registrado ainda.')); return; }
  const max = Math.max(r.super_meta, r.agendados) || 1;
  const pc = (v) => (v / max) * 100;
  const track = el('div', 'g-track');
  const zone = el('div', 'g-zone'); zone.style.left = pc(r.meta) + '%'; zone.style.width = pc(r.super_meta) - pc(r.meta) + '%';
  const fill = el('div', 'g-fill'); fill.style.width = pc(r.agendados) + '%';
  fill.style.background = `linear-gradient(90deg, var(--pink), ${statusColor(r)})`;
  track.append(zone, fill);
  const parts = [track];
  for (const [v, label, end] of [[r.meta, 'Meta', false], [r.super_meta, 'Super meta', pc(r.super_meta) > 88]]) {
    const mk = el('div', 'g-mark'); mk.style.left = `calc(${pc(v)}% - 1px)`;
    const lab = el('div', 'g-lab' + (end ? ' end' : '')); lab.style.left = pc(v) + '%';
    lab.append(label + ' ', el('b', null, String(v)));
    parts.push(mk, lab);
  }
  box.replaceChildren(...parts);
}

function renderBars(M) {
  $$('[data-bar]').forEach((track) => {
    const [aP, bP, color] = track.dataset.bar.split('|');
    const val = (path) => { const [o, f] = path.split('.'); return M[o] ? Number(M[o][f]) : NaN; };
    const a = val(aP), b = val(bP);
    const max = Math.max(Number.isFinite(a) ? a : 0, Number.isFinite(b) ? b : 0) || 1;
    const fill = el('div', 'hb-fill');
    fill.style.width = (Number.isFinite(a) ? (a / max) * 100 : 0) + '%';
    fill.style.background = `linear-gradient(90deg, color-mix(in srgb, var(--${color}) 55%, transparent), var(--${color}))`;
    const nodes = [fill];
    if (Number.isFinite(b) && b > 0) { const mk = el('div', 'hb-mark'); mk.style.left = `calc(${(b / max) * 100}% - 1.5px)`; nodes.push(mk); }
    track.replaceChildren(...nodes);
  });
}

function renderSdrBars(rows) {
  const box = $('#sdr-bars');
  if (!rows.length) { box.replaceChildren(note('Nenhum SDR no time.')); return; }
  const max = Math.max(1, d3.max(rows, (r) => Math.max(r.total || 0, r.meta_sdr || 0)));
  box.replaceChildren(...rows.map((r) => {
    const row = el('div', 'hb');
    const track = el('div', 'hb-track');
    const fill = el('div', 'hb-fill'); fill.style.width = ((r.total || 0) / max) * 100 + '%';
    fill.style.background = r.meta_sdr && r.total >= r.meta_sdr ? 'linear-gradient(90deg, var(--violet), var(--green))' : 'linear-gradient(90deg, var(--violet), var(--pink))';
    track.append(fill);
    if (r.meta_sdr) { const mk = el('div', 'hb-mark'); mk.style.left = `calc(${(r.meta_sdr / max) * 100}% - 1.5px)`; track.append(mk); }
    const val = el('span', 'hb-val');
    val.append(el('span', null, fmt(r.total, 'int')), el('small', null, ` / ${fmt(r.meta_sdr, 'dec1')} · ${fmt(r.pct_meta, 'pct')}`));
    row.append(el('span', 'hb-name', r.sdr), track, val);
    return row;
  }));
}

function showTip(box, tip, ev, lines) {
  tip.replaceChildren(...lines.map((t) => el('div', null, t)));
  tip.hidden = false;
  const b = box.getBoundingClientRect();
  let px = ev.clientX - b.left + 14;
  const py = Math.max(0, ev.clientY - b.top - 14);
  if (px + tip.offsetWidth > box.clientWidth) px = Math.max(0, ev.clientX - b.left - tip.offsetWidth - 14);
  tip.style.left = px + 'px'; tip.style.top = py + 'px';
}
function axes(svg, x, y, W, H, m, rows) {
  svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickPadding(8))
    .call((g) => { g.select('.domain').remove(); g.selectAll('line').style('stroke', '#2b2040'); });
  const step = Math.max(1, Math.ceil(rows.length / Math.max(1, Math.floor((W - m.l - m.r) / 52))));
  svg.append('g').attr('transform', `translate(0,${H - m.b})`)
    .call(d3.axisBottom(x).tickValues(rows.map((r) => r.data).filter((d, i) => i % step === 0)).tickFormat((d) => fmt(d, 'date')).tickSize(0).tickPadding(10))
    .call((g) => g.select('.domain').style('stroke', '#3a2c52'));
}
function refLine(svg, y, v, W, m, color, label) {
  svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(v)).attr('y2', y(v)).style('stroke', color).style('stroke-dasharray', '5 4').style('stroke-width', 2);
  svg.append('text').attr('x', W - m.r).attr('y', y(v) - 6).attr('text-anchor', 'end').style('fill', color).style('font-weight', '600').text(label);
}
function hover(svg, x, m, H, rows, box, tip, lines) {
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', (d) => x(d.data) - (x.step() * x.padding()) / 2).attr('width', x.step()).attr('y', m.t).attr('height', H - m.t - m.b).style('fill', 'transparent')
    .on('pointerenter pointermove', (ev, d) => showTip(box, tip, ev, lines(d)))
    .on('pointerleave', () => { tip.hidden = true; });
}

function renderChartAgend(rows) {
  const box = $('#chart-agend');
  if (!rows.length) { box.replaceChildren(note('Nenhum dia registrado ainda.')); return; }
  const W = Math.max(280, box.clientWidth), H = 270, m = { t: 22, r: 8, b: 30, l: 34 };
  const last = rows[rows.length - 1];
  const x = d3.scaleBand(rows.map((r) => r.data), [m.l, W - m.r]).padding(0.3);
  const y = d3.scaleLinear([0, (d3.max(rows, (r) => Math.max(r.agendados, r.super_meta || 0)) || 1) * 1.15], [H - m.b, m.t]).nice();
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Agendamentos por dia comparados com a meta');
  axes(svg, x, y, W, H, m, rows);
  const bw = Math.min(x.bandwidth(), 64);
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', (d) => x(d.data) + (x.bandwidth() - bw) / 2).attr('width', bw)
    .attr('y', (d) => y(d.agendados)).attr('height', (d) => y(0) - y(d.agendados)).attr('rx', 6).style('fill', statusColor);
  if (bw >= 20) svg.append('g').selectAll('text').data(rows).join('text')
    .attr('x', (d) => x(d.data) + x.bandwidth() / 2).attr('y', (d) => y(d.agendados) - 7).attr('text-anchor', 'middle')
    .style('fill', 'var(--fg)').style('font-weight', '700').style('font-size', '14px').text((d) => d.agendados);
  if (last.meta) refLine(svg, y, last.meta, W, m, 'var(--green)', `Meta ${last.meta}`);
  if (last.super_meta) refLine(svg, y, last.super_meta, W, m, 'var(--violet)', `Super meta ${last.super_meta}`);
  const tip = el('div', 'tip'); tip.hidden = true;
  hover(svg, x, m, H, rows, box, tip, (d) => [fmt(d.data, 'date'), `Agendamentos: ${d.agendados} de ${d.meta}`, `${fmt(d.pct_meta, 'pct')} da meta · ${fmt(d.pct_super, 'pct')} da super`, `Vagas ociosas: ${d.vagas_ociosas}`]);
  box.replaceChildren(svg.node(), tip);
}

function renderChartLeads(rows, p) {
  const box = $('#chart-leads');
  if (!rows.length) { box.replaceChildren(note('Nenhum dia registrado ainda.')); return; }
  const W = Math.max(280, box.clientWidth), H = 270, m = { t: 22, r: 8, b: 30, l: 34 };
  const ref = p && p.mql_nec_meta ? p.mql_nec_meta : 0;
  const x = d3.scaleBand(rows.map((r) => r.data), [m.l, W - m.r]).padding(0.3);
  const y = d3.scaleLinear([0, (Math.max(ref, d3.max(rows, (r) => r.leads)) || 1) * 1.15], [H - m.b, m.t]).nice();
  const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', 'Leads por dia, MQL e não MQL');
  axes(svg, x, y, W, H, m, rows);
  const bw = Math.min(x.bandwidth(), 64);
  const bx = (d) => x(d.data) + (x.bandwidth() - bw) / 2;
  svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', bx).attr('width', bw).attr('y', (d) => y(d.leads)).attr('height', (d) => y(0) - y(d.leads)).attr('rx', 6).style('fill', '#4b3a6b');
  svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', bx).attr('width', bw).attr('y', (d) => y(d.mql)).attr('height', (d) => y(0) - y(d.mql)).attr('rx', 6).style('fill', 'var(--pink)');
  if (bw >= 20) svg.append('g').selectAll('text').data(rows).join('text')
    .attr('x', (d) => x(d.data) + x.bandwidth() / 2).attr('y', (d) => y(d.leads) - 7).attr('text-anchor', 'middle')
    .style('fill', 'var(--fg)').style('font-weight', '700').style('font-size', '14px').text((d) => d.leads);
  if (ref) refLine(svg, y, ref, W, m, 'var(--yellow)', `MQLs p/ meta ≈ ${ref}`);
  const tip = el('div', 'tip'); tip.hidden = true;
  hover(svg, x, m, H, rows, box, tip, (d) => [fmt(d.data, 'date'), `Leads: ${d.leads}`, `MQL: ${d.mql} (${fmt(d.pct_mql, 'pct')})`, `Não MQL: ${d.nao_mql}`]);
  box.replaceChildren(svg.node(), tip);
}

function renderHist(rows) {
  const tb = $('#t-hist');
  if (!rows.length) { const tr = el('tr'); const td = el('td', 'empty', 'Nenhum dia registrado ainda.'); td.colSpan = 10; tr.append(td); tb.replaceChildren(tr); return; }
  tb.replaceChildren(...[...rows].reverse().map((r) => {
    const tr = el('tr');
    const cells = [[fmt(r.data, 'date')], [fmt(r.agendados, 'int')], [fmt(r.leads_acum, 'int')], [fmt(r.mql_acum, 'int'), 'c-pink'], [fmt(r.pct_mql_acum, 'pct')],
      [fmt(r.agend_acum, 'int'), toneClass('agend', r.agend_acum, { meta: r.meta_acum })], [fmt(r.meta_acum, 'int')], [fmt(r.pct_meta_acum, 'pct'), toneClass('meta', r.pct_meta_acum)],
      [fmt(r.vagas_acum, 'int')], [fmt(r.conv_acum, 'pct'), 'c-violet']];
    for (const [t, c] of cells) tr.append(el('td', c || null, t));
    return tr;
  }));
}

const AV = ['var(--pink)', 'var(--orange)', 'var(--violet)', 'var(--green)', 'var(--yellow)', 'var(--blue)'];
function renderTeam() {
  $$('[data-team]').forEach((box) => {
    const papel = box.dataset.team;
    const pessoas = S.equipe.filter((p) => p.papel === papel && p.ativo).sort((a, b) => a.nome.localeCompare(b.nome));
    if (!pessoas.length) { box.replaceChildren(note(papel === 'closer' ? 'Nenhum closer no time.' : 'Nenhum SDR no time.')); return; }
    box.replaceChildren(...pessoas.map((p, i) => {
      const chip = el('span', 'chip');
      const av = el('span', 'av', p.nome.trim().charAt(0).toUpperCase()); av.style.background = AV[(i + (papel === 'sdr' ? 2 : 0)) % AV.length];
      const x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', `Remover ${p.nome}`);
      x.addEventListener('click', () => salvarPessoa({ id: p.id, nome: p.nome, papel: p.papel, ativo: false }));
      chip.append(av, el('span', null, p.nome), x);
      return chip;
    }));
  });
}

function renderAcessos() {
  const box = $('#acessos');
  if (S.papel !== 'admin') { box.replaceChildren(); return; }
  box.replaceChildren(...S.permitidos.sort((a, b) => a.email.localeCompare(b.email)).map((p, i) => {
    const chip = el('span', 'chip');
    const av = el('span', 'av', p.email.charAt(0).toUpperCase()); av.style.background = AV[i % AV.length];
    const x = el('button', null, '×'); x.type = 'button'; x.setAttribute('aria-label', `Remover acesso de ${p.email}`);
    x.addEventListener('click', () => removerAcesso(p.email));
    chip.append(av, el('span', null, p.email), el('span', 'role', p.papel === 'admin' ? 'admin' : 'leitor'), x);
    return chip;
  }));
}

// ---------------------------------------------------------------------------
// Dados (Supabase)
// ---------------------------------------------------------------------------
async function loadAll() {
  const [d, a, e, c, p] = await Promise.all([
    sb.from('dias').select('data,leads,mql,closers').order('data'),
    sb.from('agendamentos').select('id,data,sdr,qtd,obs'),
    sb.from('equipe').select('id,nome,papel,ativo'),
    sb.from('config').select('meta_closer,super_closer').eq('id', 1).maybeSingle(),
    S.papel === 'admin' ? sb.from('permitidos').select('email,papel') : Promise.resolve({ data: [] }),
  ]);
  S.dias = d.data || [];
  S.ag = a.data || [];
  S.equipe = e.data || [];
  if (c.data) S.config = c.data;
  S.permitidos = p.data || [];
  render();
}

let reloadTimer = null;
const scheduleReload = () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(loadAll, 400); };

async function salvarPessoa(row) {
  const { error } = await sb.from('equipe').upsert({ ...row, atualizado_em: new Date().toISOString() });
  showMsg('data-tmsg', error ? 'erro' : 'ok');
  if (!error) await loadAll();
}

async function removerAcesso(email) {
  if (email === S.user.email.toLowerCase()) { showMsg('data-amsg', 'self'); return; }
  const { error } = await sb.from('permitidos').delete().eq('email', email);
  showMsg('data-amsg', error ? 'erro' : 'ok');
  if (!error) await loadAll();
}

// ---------------------------------------------------------------------------
// Leitura do texto colado
// ---------------------------------------------------------------------------
function parseBrief(text) {
  const t = String(text || '');
  const out = { data: null, leads: null, mql: null, naoMql: null, sdrs: [] };
  const hoje = new Date();
  const md = t.match(/(?:^|[^\d])(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?(?!\d)/);
  if (md) {
    const d = Number(md[1]), m = Number(md[2]);
    let y = md[3] ? Number(md[3]) : hoje.getFullYear();
    if (md[3] && md[3].length === 2) y += 2000;
    if (!md[3] && m > hoje.getMonth() + 2) y -= 1;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) out.data = `${y}-${pad(m)}-${pad(d)}`;
  }
  if (!out.data) {
    const low = t.toLowerCase();
    const dm = low.match(/\bdia\s*(\d{1,2})(?![\d/])/) || low.match(/(?:^|[^\d])(\d{1,2})\s*[º°ª]/);
    if (dm) {
      const d = Number(dm[1]);
      if (d >= 1 && d <= 31) {
        let y = hoje.getFullYear(), m = hoje.getMonth() + 1;
        if (d > hoje.getDate()) { m -= 1; if (m < 1) { m = 12; y -= 1; } }
        out.data = `${y}-${pad(m)}-${pad(d)}`;
      }
    }
  }
  let rest = norm(t);
  const nm = rest.match(/^[ \t*•-]*nao[ \t-]*mqls?[ \t]*[:=-]?[ \t]*(\d+)/m) || rest.match(/nao[ \t-]*mqls?[ \t]*[:=-][ \t]*(\d+)/) || rest.match(/(\d+)[ \t]*(?:sao[ \t]*)?nao[ \t-]*mqls?/);
  if (nm) { out.naoMql = Number(nm[1]); rest = rest.replace(nm[0], ' '); }
  const mq = rest.match(/^[ \t*•-]*mqls?[ \t]*[:=-]?[ \t]*(\d+)/m) || rest.match(/mqls?[ \t]*[:=-][ \t]*(\d+)/) || rest.match(/(\d+)[ \t]*(?:sao[ \t]*)?mqls?\b/);
  if (mq) out.mql = Number(mq[1]);
  const ld = rest.match(/^[ \t*•-]*leads?(?:[ \t]+(?:captad|capturad|gerad)\w*)?[ \t]*[:=-]?[ \t]*(\d+)/m) || rest.match(/leads?(?:[ \t]+(?:captad|capturad|gerad)\w*)?[ \t]*[:=-][ \t]*(\d+)/) || rest.match(/(\d+)[ \t]*leads?\b/);
  if (ld) out.leads = Number(ld[1]);
  if (out.leads == null && out.mql != null && out.naoMql != null) out.leads = out.mql + out.naoMql;
  if (out.naoMql == null && out.leads != null && out.mql != null) out.naoMql = Math.max(0, out.leads - out.mql);
  const skip = /lead|mql|agend|total|meta|^dia|data|closer/;
  for (const raw of t.split(/\n+/)) {
    if (/lead|mql/.test(norm(raw))) continue;
    const m = raw.match(/^\s*[-•*]?\s*([^\d\-–:=()]+?)\s*[-–:=]*\s*(\d+)\s*(.*)$/);
    if (!m) continue;
    const nome = m[1].trim();
    if (!nome || skip.test(norm(nome))) continue;
    out.sdrs.push({ sdr: nome.charAt(0).toUpperCase() + nome.slice(1), qtd: Number(m[2]), obs: m[3].replace(/^[\s(]+|[\s)]+$/g, '') });
  }
  return out;
}

let parsed = null;
function renderPreview() {
  const box = $('#preview'), save = $('#brief-save'), text = $('#brief-text').value, dIn = $('#brief-date');
  if (!text.trim()) { parsed = null; save.disabled = true; box.replaceChildren(); return; }
  const p = parseBrief(text);
  p.data = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dIn.value) ? dIn.value : null;
  const ativos = S.equipe.filter((x) => x.papel === 'sdr' && x.ativo);
  for (const s of p.sdrs) { const hit = ativos.find((a) => norm(a.nome) === norm(s.sdr)); s.novo = !hit; if (hit) s.sdr = hit.nome; }
  const existente = S.dias.find((r) => r.data === p.data) || null;
  const invalido = p.leads != null && p.mql != null && p.mql > p.leads;
  const vazio = p.leads == null && p.mql == null && !p.sdrs.length;
  const semData = !p.data;
  const existeNum = existente && (Number(existente.leads) || Number(existente.mql));
  const faltaNum = (p.leads == null || p.mql == null) && !existeNum;
  parsed = invalido || vazio || semData || faltaNum ? null : { ...p, existente, texto: text };
  save.disabled = !parsed;

  const pv = (label, value, cls) => { const b = el('div', 'pv'); b.append(el('span', 'pv-l', label), el('span', 'pv-v' + (cls ? ' ' + cls : ''), value)); return b; };
  const total = p.sdrs.reduce((s, x) => s + x.qtd, 0);
  const grid = el('div', 'prev-grid');
  grid.append(
    pv('Dia', p.data ? fmt(p.data, 'date') : '—', existente ? 'c-orange' : 'c-green'),
    pv('Leads', p.leads == null ? '—' : fmt(p.leads, 'int')),
    pv('MQL', p.mql == null ? '—' : fmt(p.mql, 'int'), 'c-pink'),
    pv('Não MQL', p.naoMql == null ? '—' : fmt(p.naoMql, 'int')),
    pv('Agendamentos', p.sdrs.length ? fmt(total, 'int') : '—', 'c-violet'),
  );
  const parts = [el('span', 'prev-t', 'Prévia'), grid];
  for (const s of p.sdrs) {
    const r = el('div', 'pv-sdr');
    r.append(el('span', null, s.sdr));
    if (s.novo) r.append(el('span', 'tag', 'fora do time'));
    if (s.obs) r.append(el('span', 'pv-obs', s.obs));
    r.append(el('b', null, String(s.qtd)));
    parts.push(r);
  }
  if (invalido) parts.push(el('p', 'bad', 'Os MQLs estão maiores que os leads. Confira o texto.'));
  if (vazio) parts.push(el('p', 'bad', 'Não encontrei leads, MQLs nem agendamentos no texto.'));
  if (semData) parts.push(el('p', 'bad', 'Não achei o dia no texto. Escolha o dia no campo acima para poder salvar.'));
  if (faltaNum) parts.push(el('p', 'bad', `Não achei ${p.leads == null && p.mql == null ? 'Leads e MQL' : p.leads == null ? 'Leads' : 'MQL'} no texto. Use o padrão, uma linha cada: "MQL 25" e "Leads 35".`));
  else if (p.leads == null || p.mql == null) parts.push(el('p', 'warn', 'Leads ou MQL não aparecem no texto: mantenho o que já estava salvo para esse dia.'));
  if (!p.sdrs.length && !vazio) parts.push(el('p', 'warn', 'Nenhum agendamento por SDR no texto: os agendamentos desse dia não mudam.'));
  if (p.sdrs.some((s) => s.novo)) parts.push(el('p', 'warn', 'Algum nome não está no time. O agendamento entra no total; adicione a pessoa em Time para vê-la nas barras.'));
  if (existente) parts.push(el('p', 'bad', `Atenção: o dia ${fmt(p.data, 'date')} já tem registro (${fmt(existente.leads, 'int')} leads, ${fmt(existente.mql, 'int')} MQL). Salvar vai substituir esses números.`));
  box.replaceChildren(...parts);
}

async function salvarDia() {
  const p = parsed;
  if (!p) return;
  const btn = $('#brief-save');
  btn.disabled = true;
  showMsg('data-mmsg', 'salvando');
  try {
    const ex = p.existente || {};
    const closers = Number(ex.closers) || S.M.time.closers;
    const agora = new Date().toISOString();
    let r = await sb.from('dias').upsert({ data: p.data, leads: p.leads ?? (Number(ex.leads) || 0), mql: p.mql ?? (Number(ex.mql) || 0), closers, atualizado_em: agora });
    if (r.error) throw r.error;
    if (p.sdrs.length) {
      const rows = p.sdrs.map((s) => ({ id: `${p.data}_${slug(s.sdr)}`, data: p.data, sdr: s.sdr, qtd: s.qtd, obs: s.obs, atualizado_em: agora }));
      r = await sb.from('agendamentos').upsert(rows);
      if (r.error) throw r.error;
      const ids = rows.map((x) => x.id);
      // Nada é apagado: quem saiu do briefing fica com 0 naquele dia (o valor anterior fica no histórico)
      const zerar = S.ag.filter((a) => a.data === p.data && !ids.includes(a.id) && Number(a.qtd))
        .map((a) => ({ id: a.id, data: a.data, sdr: a.sdr, qtd: 0, obs: 'removido ao reenviar o dia', atualizado_em: agora }));
      if (zerar.length) { r = await sb.from('agendamentos').upsert(zerar); if (r.error) throw r.error; }
    }
    await sb.from('registros_texto').insert({ data: p.data, texto: p.texto });
    showMsg('data-mmsg', 'ok');
    S.f = { ...S.f, mes: p.data.slice(0, 7), dia: p.data, cap: '', fun: '' };
    $('#brief-text').value = ''; $('#brief-date').value = ''; dateTouched = false;
    renderPreview();
    await loadAll();
    setTimeout(() => { const d = $('#modal-registrar'); if (d.open) d.close(); showMsg('data-mmsg', null); }, 1200);
  } catch (e) {
    console.error(e);
    showMsg('data-mmsg', 'erro');
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------
let dateTouched = false;
function wire() {
  $('#sel-mes').addEventListener('change', (e) => { S.f = { mes: e.target.value, dia: '', cap: '', fun: '' }; render(); });
  $('#sel-dia').addEventListener('change', (e) => { S.f.dia = e.target.value; render(); });
  $$('[data-filter]').forEach((inp) => inp.addEventListener('change', () => {
    if (!inp.value) { S.f[inp.dataset.filter] = ''; render(); return; }
    if (inp.validity.valid) { S.f[inp.dataset.filter] = inp.value; render(); }
  }));
  $$('[data-clear]').forEach((b) => b.addEventListener('click', () => { S.f[b.dataset.clear] = ''; render(); }));

  const dlg = $('#modal-registrar'), ta = $('#brief-text'), dIn = $('#brief-date');
  $$('[data-open-modal]').forEach((b) => b.addEventListener('click', () => {
    showMsg('data-mmsg', null);
    if (!ta.value.trim()) { dIn.value = ''; dateTouched = false; }
    if (!dlg.open) dlg.showModal();
    ta.focus();
    renderPreview();
  }));
  $$('[data-close-modal]').forEach((b) => b.addEventListener('click', () => dlg.close()));
  dIn.addEventListener('input', () => { dateTouched = !!dIn.value; showMsg('data-mmsg', null); renderPreview(); });
  ta.addEventListener('input', () => {
    showMsg('data-mmsg', null);
    if (!dateTouched) dIn.value = parseBrief(ta.value).data || '';
    renderPreview();
  });
  $('#brief-save').addEventListener('click', salvarDia);

  $$('form[data-add]').forEach((f) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const papel = f.dataset.add, input = f.querySelector('input[name="nome"]');
    const nome = input.value.trim();
    if (!nome) return;
    await salvarPessoa({ id: `${papel}-${slug(nome)}`, nome: nome.charAt(0).toUpperCase() + nome.slice(1), papel, ativo: true });
    input.value = '';
  }));

  $('#form-metas').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.currentTarget;
    const m = Number(f.meta_closer.value), s = Number(f.super_closer.value);
    if (!(m > 0) || !(s >= m)) { showMsg('data-tmsg', 'invalido'); return; }
    const { error } = await sb.from('config').upsert({ id: 1, meta_closer: m, super_closer: s, atualizado_em: new Date().toISOString() });
    showMsg('data-tmsg', error ? 'erro' : 'ok');
    if (!error) await loadAll();
  });

  $('#form-acesso').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = ev.currentTarget;
    const email = f.email.value.trim().toLowerCase();
    if (!email) return;
    const { error } = await sb.from('permitidos').upsert({ email, papel: f.papel.value });
    showMsg('data-amsg', error ? 'erro' : 'ok');
    if (!error) { f.email.value = ''; await loadAll(); }
  });

  $('#logout').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });

  let rt = null;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => S.M && render(), 150); });
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------
function showLogin(msg) {
  $('#app').hidden = true;
  $('#login').hidden = false;
  if (msg) showMsg('data-lmsg', msg);
}

$('#login-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!sb) { showMsg('data-lmsg', 'config'); return; }
  const email = ev.currentTarget.email.value.trim().toLowerCase();
  showMsg('data-lmsg', 'enviando');
  const { data: ok, error } = await sb.rpc('email_permitido', { e: email });
  if (error) { showMsg('data-lmsg', 'erro'); return; }
  if (!ok) { showMsg('data-lmsg', 'negado'); return; }
  const { error: e2 } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
  showMsg('data-lmsg', e2 ? 'erro' : 'enviado');
});

let started = false;
async function start(session) {
  if (started) return;
  started = true;
  S.user = session.user;
  const email = (S.user.email || '').toLowerCase();
  const { data: me } = await sb.from('permitidos').select('email,papel').eq('email', email).maybeSingle();
  if (!me) { started = false; await sb.auth.signOut(); showLogin('negado'); return; }
  S.papel = me.papel;
  document.body.classList.toggle('is-admin', S.papel === 'admin');
  $('#me-email').textContent = email;
  $('#me-papel').textContent = S.papel === 'admin' ? 'admin' : 'leitor';
  $('#login').hidden = true;
  $('#app').hidden = false;
  wire();
  await loadAll();
  sb.channel('rox-sdr')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'dias' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'agendamentos' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'equipe' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'config' }, scheduleReload)
    .subscribe();
}

(async () => {
  if (!sb) { showLogin('config'); return; }
  sb.auth.onAuthStateChange((_e, session) => { if (session) setTimeout(() => start(session), 0); });
  const { data: { session } } = await sb.auth.getSession();
  if (session) start(session); else showLogin();
})();
