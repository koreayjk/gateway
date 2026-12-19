// Center budget plan for the office (migration 20270123000000_center_budget.sql): income and expense lines per term and country,
// totals, the balance, and the ADVANCE support fee from the fee tally as a reference. Only the Center Director can change lines (RLS).
(() => {
  const AV = P.V.admin, sb = () => P.sb, live = () => P.me && P.me.live;
  const must = r => { if (r.error) throw r.error; return r.data };
  const usd = n => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amt = l => Number(l.qty) * Number(l.unit_usd);
  const S = { lines: [], countries: [] };
  const redo = () => { const el = $('#bd'); if (el) load(el).catch(() => {}) };
  async function load(el) {
    const tt = must(await sb().from('terms').select('*').order('starts_on', { ascending: false })); S.terms = tt; S.tid = S.tid && tt.some(t => t.id === S.tid) ? S.tid : (tt[0] || {}).id;
    S.lines = S.tid ? must(await sb().from('budget_lines').select('*').eq('term_id', S.tid).order('created_at')) : [];
    const br = await Promise.resolve().then(() => sb().from('bereas').select('country_code, country_name')).then(x => x.error ? { data: [] } : x, () => ({ data: [] }));
    S.countries = [...new Map((br.data || []).map(b => [b.country_code, b.country_name])).entries()];
    const fr = S.tid ? await sb().rpc('fee_tally', { p_term: S.tid }) : null; S.fee = fr && !fr.error && fr.data ? Number(fr.data.total) : null;
    const inc = S.lines.filter(l => l.kind === 'income'), exp = S.lines.filter(l => l.kind === 'expense'), sum = a => a.reduce((s, l) => s + amt(l), 0), bal = sum(inc) - sum(exp);
    const cc = [...new Set(S.lines.map(l => l.country_code || ''))].sort();
    const row = l => `<tr class="click" data-act="bdForm" data-id="${l.id}"><td>${esc(l.label)}</td><td>${esc(l.country_code || T('센터 전체', 'Center'))}</td><td>${l.qty}</td><td>${usd(l.unit_usd)}</td><td><b>${usd(amt(l))}</b></td></tr>`;
    const tbl = (rows, none) => `<div class="tw"><table class="t"><thead><tr><th>${T('항목', 'Item')}</th><th>${T('나라', 'Country')}</th><th>${T('수량', 'Qty')}</th><th>${T('단가', 'Unit')}</th><th>${T('금액', 'Amount')}</th></tr></thead><tbody>${rows.map(row).join('') || `<tr><td colspan="5" class="empty">${none}</td></tr>`}</tbody></table></div>`;
    el.innerHTML = `<div class="card" id="bdPrint"><h2>${T('센터 예산 계획', 'Center budget plan')} <small>${T('금액은 USD, 모든 수치는 [확인]', 'USD, all figures [confirm]')}</small></h2>
<div class="row" style="gap:8px;align-items:end;flex-wrap:wrap"><label class="fl">${T('학기', 'Term')}<select class="sel" data-change="bdTerm">${tt.map(t => `<option value="${t.id}" ${t.id === S.tid ? 'selected' : ''}>${esc(t.code)}</option>`).join('')}</select></label><button class="btn xs dk" data-act="bdForm" data-kind="income">+ ${T('수입 항목', 'Income line')}</button><button class="btn xs dk" data-act="bdForm" data-kind="expense">+ ${T('지출 항목', 'Expense line')}</button>${S.fee != null ? `<button class="btn xs line" data-act="bdFee">${T('지원비 반영', 'Add support fee')} (${usd(S.fee)})</button>` : ''}<button class="btn xs line" data-act="bdPrint">${T('인쇄', 'Print')}</button></div>
<div class="grid g3" style="margin:16px 0"><div class="card kpi"><small>${T('수입', 'Income')}</small><b>${usd(sum(inc))}</b></div><div class="card kpi"><small>${T('지출', 'Expenses')}</small><b>${usd(sum(exp))}</b></div><div class="card kpi"><small>${T('잔액', 'Balance')}</small><b style="${bal < 0 ? 'color:#b3261e' : ''}">${usd(bal)}</b></div></div>
<h3 style="margin:8px 0">${T('수입', 'Income')}</h3>${tbl(inc, T('수입 항목이 없습니다 (예: 나라별 수업료 × 예상 수강생)', 'No income lines yet (e.g. tuition per country × expected students)'))}
<h3 style="margin:16px 0 8px">${T('지출', 'Expenses')}</h3>${tbl(exp, T('지출 항목이 없습니다 (예: 강사 사례비, ADVANCE 지원비)', 'No expense lines yet (e.g. instructor honoraria, ADVANCE support fee)'))}
${cc.length > 1 ? `<h3 style="margin:16px 0 8px">${T('나라별 잔액', 'Balance by country')}</h3><div class="list">${cc.map(c => { const v = S.lines.filter(l => (l.country_code || '') === c).reduce((s, l) => s + (l.kind === 'income' ? 1 : -1) * amt(l), 0); return `<div><div class="gr"><b>${esc(c || T('센터 전체', 'Center'))}</b></div><span>${usd(v)}</span></div>` }).join('')}</div>` : ''}</div>`;
  }
  AV.budget = () => !live() ? { title: T('센터 예산', 'Center budget'), html: `<div class="empty">${T('실제 계정에서만 사용할 수 있습니다', 'Available for real accounts only')}</div>` } : ({ title: T('센터 예산', 'Center budget'), html: '<div id="bd"><div class="empty">…</div></div>', after: async () => { const el = $('#bd'); try { await load(el) } catch (e) { el.innerHTML = `<div class="callout">${T('불러오지 못했습니다. 마이그레이션(20270123000000_center_budget.sql)을 확인하세요.', 'Could not load. Check migration 20270123000000_center_budget.sql.')}</div>` } } });
  const fail = e => toast(e.code === '42501' ? T('센터 디렉터만 수정할 수 있습니다', 'Only the Center Director can change the budget') : T('저장할 수 없습니다: ', 'Cannot save: ') + e.message);
  Object.assign(P.ACT, {
    bdTerm: el => { S.tid = el.value; redo() },
    bdPrint: () => P.printSheet($('#bdPrint')),
    bdForm: el => { const l = el.dataset.id ? S.lines.find(x => x.id === el.dataset.id) : null, kind = l ? l.kind : el.dataset.kind;
      P.modal(mdHead(l ? T('예산 항목 수정', 'Edit budget line') : kind === 'income' ? T('수입 항목 추가', 'Add income line') : T('지출 항목 추가', 'Add expense line')) + `<form class="frm" data-submit="bdSave" data-id="${l ? l.id : ''}" data-kind="${kind}"><label class="fl">${T('항목', 'Item')}<input class="in" name="label" required value="${esc(l ? l.label : '')}" placeholder="${kind === 'income' ? T('미얀마 수업료', 'Myanmar tuition') : T('강사 사례비', 'Instructor honorarium')}"></label>
<div class="two"><label class="fl">${T('나라 코드 (비우면 센터 전체)', 'Country code (blank = whole center)')}<input class="in" name="country_code" list="bdCc" maxlength="2" pattern="[A-Za-z]{2}" style="text-transform:uppercase" value="${esc(l && l.country_code || '')}"><datalist id="bdCc">${S.countries.map(([c, n]) => `<option value="${esc(c)}">${esc(n)}</option>`).join('')}</datalist></label><label class="fl">${T('수량 (예: 예상 수강생)', 'Quantity (e.g. expected students)')}<input class="in" type="number" step="0.01" min="0" name="qty" required value="${l ? l.qty : 1}"></label></div>
<div class="two"><label class="fl">${T('단가 (USD)', 'Unit amount (USD)')}<input class="in" type="number" step="0.01" min="0" name="unit_usd" required value="${l ? l.unit_usd : ''}"></label><label class="fl">${T('메모', 'Note')}<input class="in" name="note" value="${esc(l && l.note || '')}"></label></div>
<div class="row" style="gap:10px"><button class="btn dk">${T('저장', 'Save')}</button>${l ? `<button type="button" class="btn line" data-act="bdDel" data-id="${l.id}">${T('삭제', 'Delete')}</button>` : ''}</div></form>`) },
    bdSave: async f => { const d = new FormData(f), id = f.dataset.id, cc = (d.get('country_code') || '').trim().toUpperCase(), rec = { kind: f.dataset.kind, label: d.get('label').trim(), country_code: cc || null, qty: Number(d.get('qty')), unit_usd: Number(d.get('unit_usd')), note: (d.get('note') || '').trim() || null };
      const { error } = id ? await sb().from('budget_lines').update(rec).eq('id', id) : await sb().from('budget_lines').insert({ ...rec, term_id: S.tid }); if (error) return fail(error); P.close(); toast(T('저장했습니다', 'Saved')); redo() },
    bdDel: async el => { if (!confirm(T('이 항목을 삭제할까요?', 'Delete this line?'))) return; const { error } = await sb().from('budget_lines').delete().eq('id', el.dataset.id); if (error) return fail(error); P.close(); redo() },
    bdFee: async () => { const { error } = await sb().from('budget_lines').insert({ term_id: S.tid, kind: 'expense', label: 'ADVANCE Support Fee (fee tally)', qty: 1, unit_usd: S.fee, note: 'From the fee tally of this term [confirm]' }); if (error) return fail(error); toast(T('반영했습니다', 'Added')); redo() }
  });
})();
