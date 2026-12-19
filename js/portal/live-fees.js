// Fee tally for the office (migration 20270115000000_fee_tally.sql): support fee per course for a term, a printable total, and the editable rates.
(() => {
  const AV = P.V.admin, sb = () => P.sb, live = () => P.me && P.me.live;
  const must = r => { if (r.error) throw r.error; return r.data };
  const usd = n => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const S = {};
  async function load(el) {
    const [tt, rr] = await Promise.all([sb().from('terms').select('*'), sb().from('fee_rates').select('*')]);
    const terms = must(tt), rates = must(rr); S.terms = terms; S.tid = S.tid && terms.some(t => t.id === S.tid) ? S.tid : (terms[0] || {}).id;
    let tally = null; if (S.tid) { const r = await sb().rpc('fee_tally', { p_term: S.tid }); tally = r.error ? null : r.data }
    el.innerHTML = `<div class="card"><h2>${T('수수료 집계', 'Fee tally')} <small>${T('ADVANCE 지원비 = 수강생 × 학점 × 단가 [확인]', 'Support fee = students × credits × rate [confirm]')}</small></h2>
<div class="row" style="gap:8px;align-items:end;flex-wrap:wrap"><label class="fl">${T('학기', 'Term')}<select class="sel" data-change="feTerm">${terms.map(t => `<option value="${t.id}" ${t.id === S.tid ? 'selected' : ''}>${esc(t.code)}</option>`).join('')}</select></label><button class="btn xs line" data-act="fePrint">${T('인쇄', 'Print')}</button></div>
${tally ? `<div class="tw" id="fePrint"><table class="t"><thead><tr><th>${T('과목', 'Course')}</th><th>${T('학점', 'Credits')}</th><th>${T('수강생', 'Students')}</th><th>${T('지원비', 'Fee')}</th></tr></thead><tbody>${tally.rows.map(r => `<tr><td>${esc(r.code)} · ${esc(r.title)}</td><td>${r.credits}</td><td>${r.students}</td><td>${usd(r.fee)}</td></tr>`).join('') || `<tr><td colspan="4" class="empty">${T('개설 강좌 없음', 'No offerings')}</td></tr>`}</tbody><tfoot><tr><td colspan="3"><b>${T('합계', 'Total')}</b> <span class="xs mute">(${usd(tally.rate)} / ${T('학점', 'credit')})</span></td><td><b>${usd(tally.total)}</b></td></tr></tfoot></table></div>` : `<div class="empty">${T('집계할 수 없습니다. 마이그레이션(20270115000000_fee_tally.sql)과 단가를 확인하세요.', 'Cannot tally. Check migration 20270115000000_fee_tally.sql and the rates.')}</div>`}</div>
<div class="card" style="margin-top:14px"><h2>${T('단가', 'Rates')} <small>${T('운영 매뉴얼 기준, 확정 전', 'From the manual, to be confirmed')}</small></h2><div class="list">${rates.map(r => `<div><div class="gr"><b>${esc(P.lang === 'ko' ? r.label_ko || r.label : r.label)}</b><div class="xs mute">${esc(r.note || '')}</div></div><form class="row" data-submit="feRate" data-code="${r.code}" style="gap:6px"><input class="in" name="amt" type="number" step="0.01" min="0" value="${r.amount_usd}" style="width:90px"><span class="xs mute">/ ${r.unit}</span><button class="btn xs line" type="submit">${T('저장', 'Save')}</button></form></div>`).join('')}</div></div>`;
  }
  AV.fees = () => !live() ? { title: T('수수료 집계', 'Fee tally'), html: `<div class="empty">${T('실제 계정에서만 사용할 수 있습니다', 'Available for real accounts only')}</div>` } : ({ title: T('수수료 집계', 'Fee tally'), html: '<div id="fe"><div class="empty">…</div></div>', after: async () => { const el = $('#fe'); try { await load(el) } catch (e) { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270115000000_fee_tally.sql)을 확인하세요.', 'Could not load. Check migration 20270115000000_fee_tally.sql.')}</div>` } } });
  Object.assign(P.ACT, {
    feTerm: el => { S.tid = el.value; P.render() },
    fePrint: () => P.printSheet($('#fePrint')),
    feRate: async f => { const { error } = await sb().from('fee_rates').update({ amount_usd: Number(new FormData(f).get('amt')) }).eq('code', f.dataset.code); if (error) return toast(T('저장할 수 없습니다: ', 'Cannot save: ') + error.message); toast(T('저장했습니다', 'Saved')); P.render() }
  });
})();
