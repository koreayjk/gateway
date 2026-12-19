// Shared layout + language + reveal for the public pages.
// Pages: <body data-page="programs"> <div id="layout-top"></div> ... <div id="layout-bottom"></div>
// Bilingual copy is written inline as <k>한국어</k><e>English</e>; <html lang> picks which one shows.
const Site = (() => {
  const root = new URL('../', document.currentScript.src).href;
  const page = document.body.dataset.page || '';
  const L = (k, e) => `<k>${k}</k><e>${e}</e>`;
  const NAV = [
    ['about', '소개', 'About'], ['programs', '과정', 'Programs'], ['faculty', '교수진', 'Faculty'],
    ['admissions', '입학', 'Admissions'], ['contact', '문의', 'Contact']
  ];
  let lang = 'ko';
  try { lang = localStorage.getItem('gw.lang') || ((navigator.language || '').startsWith('ko') ? 'ko' : 'en') } catch (e) {}
  const setLang = l => {
    lang = l; document.documentElement.lang = l;
    try { localStorage.setItem('gw.lang', l) } catch (e) {}
    document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === l));
    document.querySelectorAll('[data-ph-ko]').forEach(el => el.placeholder = l === 'ko' ? el.dataset.phKo : el.dataset.phEn);
  };
  setLang(lang);

  function top() {
    const links = NAV.map(n => `<a href="${root}${n[0]}/"${n[0] === page ? ' aria-current="page"' : ''}>${L(n[1], n[2])}</a>`).join('');
    document.getElementById('layout-top').outerHTML = `<a class="skip" href="#main">${L('본문으로 건너뛰기', 'Skip to content')}</a>
<aside class="prop" aria-label="Notice">${L('디자인 제안 — 공식 웹사이트가 아닙니다. 모든 내용은 확정 전 초안이며, 포털은 데모 데이터입니다.', 'Design proposal — not the official website. All content is a draft until confirmed; the portal uses demo data.')}</aside>
<div class="ut"><div class="wrap"><a href="mailto:go4thevision@gmail.com">go4thevision@gmail.com</a><span class="ut-c">Gateway Asia Bible Institute · ADVANCE P2</span><div class="lang" role="group" aria-label="Language"><button type="button" data-l="ko" aria-pressed="false">한</button><button type="button" data-l="en" aria-pressed="false">EN</button></div></div></div>
<header class="nav"><div class="wrap">
<a class="brand lg" href="${root}" aria-label="Gateway Seminary · ADVANCE"><img src="${root}img/logo-gateway.svg" alt="" width="105" height="34"><small>ADVANCE</small></a>
<nav class="menu" aria-label="Main">${links}</nav>
<div class="nr"><a class="btn w sm hide-m" href="${root}portal/">${L('학생·교수 포털', 'Portal')}</a><a class="btn acc sm hide-m" href="${root}admissions/#apply">${L('지원하기', 'Apply')}</a>
<button class="burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="mnav"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 9h16M4 15h16"/></svg></button></div>
</div></header>
<div class="mnav" id="mnav" role="dialog" aria-modal="true" aria-label="Menu"><button class="mclose" type="button" aria-label="Close">✕</button>
${NAV.map(n => `<a href="${root}${n[0]}/">${L(n[1], n[2])}</a>`).join('')}<a href="${root}portal/" style="color:var(--acc2)">${L('포털 로그인', 'Portal sign-in')}</a><a href="${root}admissions/#apply" style="color:var(--acc)">${L('지원하기', 'Apply')}</a></div>`;
    setLang(lang);
    const m = document.getElementById('mnav'), bg = document.querySelector('.burger');
    const close = () => { m.classList.remove('on'); bg.setAttribute('aria-expanded', 'false'); document.body.style.overflow = '' };
    bg.onclick = () => { m.classList.add('on'); bg.setAttribute('aria-expanded', 'true'); document.body.style.overflow = 'hidden' };
    m.onclick = e => { if (e.target.closest('a') || e.target.closest('.mclose')) close() };
    addEventListener('keydown', e => { if (e.key === 'Escape') close() });
    document.querySelectorAll('.lang button').forEach(b => b.onclick = () => setLang(b.dataset.l));
  }

  function bottom() {
    document.getElementById('layout-bottom').outerHTML = `<footer><div class="wrap"><div class="fg">
<div><a class="brand lg" href="${root}" aria-label="Gateway Seminary · ADVANCE"><img src="${root}img/logo-gateway.svg" alt="" width="105" height="34"><small>ADVANCE</small></a>
<p style="margin-top:14px;max-width:26em">${L('사역의 자리에서 배우는 신학 교육. Gateway Asia Bible Institute, Gateway Seminary의 ADVANCE 프로그램.', 'Theological education from within your ministry. The ADVANCE program of Gateway Seminary.')} <b>Gateway Asia Bible Institute</b> · ${L('ADVANCE 센터 P2', 'ADVANCE center P2')}</p>
<p class="xs" style="margin-top:10px;max-width:34em;opacity:.8">${L('ADVANCE는 Gateway Seminary의 비인가(non-accredited) 학부 이전 수준 신학·사역 훈련 프로그램입니다. ADVANCE 센터는 Gateway Seminary의 분교가 아닙니다. 수료자는 Gateway Seminary가 발급하는 ADVANCE 수료증·디플로마를 받습니다.', 'ADVANCE is a non-accredited program of Gateway Seminary that provides pre-baccalaureate theological ministry training. ADVANCE centers are not satellite campuses of Gateway Seminary. Students receive ADVANCE certificates or diplomas from Gateway Seminary.')}</p></div>
<div><h2>${L('탐색', 'Explore')}</h2><ul>${NAV.map(n => `<li><a href="${root}${n[0]}/">${L(n[1], n[2])}</a></li>`).join('')}</ul></div>
<div><h2>${L('재학생·교수', 'Community')}</h2><ul><li><a href="${root}portal/">${L('학생 포털', 'Student portal')}</a></li><li><a href="${root}portal/#professor">${L('교수 포털', 'Faculty portal')}</a></li><li><a href="${root}portal/#admin">${L('행정실', 'Academic office')}</a></li></ul></div>
<div><h2>${L('연락', 'Contact')}</h2><ul><li>Hyeok Kim</li><li><a href="mailto:go4thevision@gmail.com">go4thevision@gmail.com</a></li><li>South Korea</li></ul></div>
</div><div class="fb"><span>© 2026 ${L('디자인 제안 — Gateway Asia Bible Institute · ADVANCE', 'Design proposal — Gateway Asia Bible Institute · ADVANCE')}</span><span>${L('Gateway 로고는 ADVANCE 사무국의 사용 승인을 받아 사용합니다.', 'The Gateway logo is used with approval from the ADVANCE office.')}</span></div></div></footer><div class="toast" id="toast" role="status" aria-live="polite"></div>`;
    // photo slots: use img/<file> when it exists, otherwise keep the placeholder
    document.querySelectorAll('.ph[data-src]').forEach(f => { const im = new Image(); im.alt = ''; im.onload = () => { f.insertBefore(im, f.firstChild); f.classList.add('has') }; im.src = root + f.dataset.src });
    // scroll reveal
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: .12 });
    document.querySelectorAll('.rv').forEach(el => io.observe(el));
    // statement: words light up as you scroll
    document.querySelectorAll('[data-lit]').forEach(p => {
      const spans = [...p.querySelectorAll('mark')];
      const upd = () => { const r = p.getBoundingClientRect(), v = innerHeight; const pr = Math.min(1, Math.max(0, (v * .85 - r.top) / (r.height + v * .4)));
        spans.forEach((s, i) => { s.style.color = pr > (i + .4) / spans.length ? (s.classList.contains('g') ? 'var(--acc)' : '#fff') : '' }) };
      addEventListener('scroll', upd, { passive: true }); upd();
    });
  }
  return { top, bottom, L, root, setLang };
})();
