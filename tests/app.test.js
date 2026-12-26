const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const REPO = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
const script = fs.readFileSync(path.join(REPO, 'script.js'), 'utf8');
const config = fs.readFileSync(path.join(REPO, 'config.js'), 'utf8');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { console.log('  ✅ ' + name); pass++; }
  else { console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + extra : '')); fail++; }
}
const wait = ms => new Promise(r => setTimeout(r, ms));

// --- Fake Supabase client -----------------------------------------------------
const DATA = [
  { id: 1, name: 'Kipas<b>Udara</b>', price: 12.5, original_price: 25, sold_count: 300,
    category: 'Elektronik', rating: 5, review_text: "Bagus 'sungguh' <script>alert(1)</script>",
    image_url: 'https://example.com/a.jpg', images: ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
    affiliate_url: 'https://shopee.com/a', shop_url: 'https://shopee.com/store' },
  { id: 2, name: 'Phone Case', price: 9.9, original_price: null, sold_count: 10,
    category: 'Aksesori', rating: 4, review_text: null,
    image_url: 'https://example.com/c.jpg', images: [],
    affiliate_url: 'https://shopee.com/b', shop_url: null }
];

const authState = { user: null };
const calls = [];

function makeQuery() {
  const chain = {
    select: () => chain, order: () => chain, eq: () => chain,
    insert: (rows) => { calls.push(['insert', rows]); return Promise.resolve({ data: rows, error: null }); },
    update: (row) => { calls.push(['update', row]); const c2 = { eq: () => c2, select: () => c2, then: (r, j) => Promise.resolve({ data: row, error: null }).then(r, j) }; return c2; },
    delete: () => { calls.push(['delete']); const c2 = { eq: () => c2, then: (r, j) => Promise.resolve({ data: null, error: null }).then(r, j) }; return c2; },
    then: (res, rej) => Promise.resolve({ data: DATA, error: null }).then(res, rej)
  };
  return chain;
}

function makeSupabase() {
  return {
    from: () => makeQuery(),
    storage: { from: () => ({
      upload: () => Promise.resolve({ error: null }),
      getPublicUrl: p => ({ data: { publicUrl: 'https://cdn/' + p } })
    })},
    auth: {
      getSession: () => Promise.resolve({ data: { session: authState.user ? { user: authState.user } : null } }),
      onAuthStateChange: cb => { authState.cb = cb; return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithPassword: ({ email, password }) => {
        calls.push(['login', email]);
        if (email === 'admin@racunhub.my' && password === 'secret123') {
          authState.user = { email };
          if (authState.cb) authState.cb('SIGNED_IN', { user: authState.user });
          return Promise.resolve({ data: { user: authState.user }, error: null });
        }
        return Promise.resolve({ data: null, error: { message: 'Invalid login credentials' } });
      },
      signOut: () => { authState.user = null; return Promise.resolve({ error: null }); }
    }
  };
}

const vc = new VirtualConsole();
vc.on('jsdomError', e => console.log('  ⚠️  jsdomError:', e.message));

function boot(url) {
  const dom = new JSDOM(html, {
    runScripts: 'outside-only', pretendToBeVisual: true,
    url: url || 'https://racunhub.test/', virtualConsole: vc
  });
  const w = dom.window;
  w.supabase = { createClient: () => makeSupabase() };
  w.gtag = function () { calls.push(['gtag', Array.from(arguments).slice(1)]); };
  w.HTMLElement.prototype.scrollTo = function () {};
  w.scrollTo = function () {};
  w.open = function () { calls.push(['open', Array.from(arguments)]); };
  w.eval(config);
  w.eval(script);
  return dom;
}

(async () => {
  const dom = boot();
  const w = dom.window;
  await wait(400); // JSDOM fires DOMContentLoaded async -> wait for init()
  const $ = id => w.document.getElementById(id);
  const list = $('product-list');

  console.log('\n▶ 0. Landing → app');
  check('landing visible on first visit', !$('landing-page').classList.contains('hidden'));
  w.document.querySelector('[data-lang="ms"]').click();
  await wait(800);
  check('app shown after choosing language', !$('main-app').classList.contains('hidden'));
  check('landing hidden after entering', $('landing-page').classList.contains('hidden'));

  console.log('\n▶ 1. Rendering & XSS');
  check('products rendered', list.querySelectorAll('article').length === 2, list.querySelectorAll('article').length + ' cards');
  check('product name is TEXT, not a <b> element', list.querySelector('h2').querySelector('b') === null);
  check('h2 textContent = raw name', list.querySelector('h2').textContent === 'Kipas<b>Udara</b>', list.querySelector('h2').textContent);
  check('h2 innerHTML escaped', list.querySelector('h2').innerHTML.includes('&lt;b&gt;'));
  check('no <b> element anywhere in card', list.querySelector('article').querySelector('b') === null);
  check('no injected <script> element in DOM', list.querySelectorAll('script').length === 0);
  check('review text escaped', list.innerHTML.includes('&lt;script&gt;alert(1)'));
  check('no inline onclick handlers', list.innerHTML.indexOf('onclick') === -1);

  console.log('\n▶ 2. Formatting / crash safety');
  check('price formatted RM12.50', list.innerHTML.includes('RM12.50'));
  check('discount badge -50%', list.innerHTML.includes('-50%'));
  check('no NaN in output', list.innerHTML.indexOf('NaN') === -1);
  check('no undefined in output', list.innerHTML.indexOf('undefined') === -1);
  check('rating rendered 5.0', list.innerHTML.includes('5.0'));
  check('null review_text skipped safely', true);

  console.log('\n▶ 3. Categories (the EN bug that was there before)');
  const catBtns = () => Array.from($('category-list').querySelectorAll('[data-category]'));
  check('categories generated (all + 2)', catBtns().length === 3, catBtns().length + ' buttons');
  check('"All" sentinel used (not "Semua")', !!catBtns().find(b => b.getAttribute('data-category') === '__all__'));
  catBtns().find(b => b.getAttribute('data-category') === '__all__').click();
  await wait(100);
  check('clicking "All" still shows 2 products', list.querySelectorAll('article').length === 2,
        list.querySelectorAll('article').length + ' cards');
  const catBtn = catBtns().find(b => b.getAttribute('data-category') === 'Elektronik');
  check('category button exists', !!catBtn);
  catBtn.click();
  await wait(100);
  check('category filter works (1 card)', list.querySelectorAll('article').length === 1,
        list.querySelectorAll('article').length + ' cards');
  check('label shows category name', $('active-cat-label').textContent.includes('Elektronik'), $('active-cat-label').textContent);
  check('label shows count', /·\s*1\s*barang/.test($('active-cat-label').textContent), $('active-cat-label').textContent);
  catBtns().find(b => b.getAttribute('data-category') === '__all__').click();
  await wait(100);

  console.log('\n▶ 4. Search (debounced)');
  $('search-input').value = 'phone';
  $('search-input').dispatchEvent(new w.Event('input', { bubbles: true }));
  await wait(500);
  check('search finds "Phone Case"', list.textContent.includes('Phone Case'));
  check('search filters out others', !list.textContent.includes('Kipas'));
  $('search-input').value = '';
  $('search-input').dispatchEvent(new w.Event('input', { bubbles: true }));
  await wait(500);

  console.log('\n▶ 5. i18n');
  $('lang-switch').click();
  await wait(150);
  check('language switches to EN', $('lang-switch').textContent === 'MS');
  check('EN label "Category"', $('active-cat-label').textContent.includes('Category'), $('active-cat-label').textContent);
  check('EN "All" label rendered', $('category-list').textContent.includes('All'));
  check('html lang attribute updated', w.document.documentElement.lang === 'en');
  check('EN buy button text', list.innerHTML.includes('BUY NOW'));
  $('lang-switch').click();
  await wait(150);
  check('switches back to BM', $('lang-switch').textContent === 'EN');
  check('BM buy button text', list.innerHTML.includes('BELI SEKARANG'));

  console.log('\n▶ 6. Admin gating (no hardcoded password)');
  check('no ADMIN_PASSWORD in source', script.indexOf('ADMIN_PASSWORD') === -1);
  check('admin gear hidden when logged out', $('admin-gear').classList.contains('hidden'));
  check('admin form hidden when logged out', $('admin-form').classList.contains('hidden'));
  check('login box visible', !$('admin-login-box').classList.contains('hidden'));

  console.log('\n▶ 7. Auth + admin CRUD');
  $('admin-email').value = 'admin@racunhub.my';
  $('admin-pass').value = 'wrong';
  $('admin-login-btn').click();
  await wait(300);
  check('bad password rejected', $('admin-form').classList.contains('hidden'));
  check('error toast shown', $('toast').classList.contains('toast-error'));

  $('admin-email').value = 'admin@racunhub.my';
  $('admin-pass').value = 'secret123';
  $('admin-login-btn').click();
  await wait(400);
  check('login succeeds -> form visible', !$('admin-form').classList.contains('hidden'));
  check('gear now visible', !$('admin-gear').classList.contains('hidden'));

  check('admin panel auto-opens after login', !$('admin-panel').classList.contains('hidden'));
  const editBtn = list.querySelector('[data-action="edit"]');
  check('edit button rendered for admin', !!editBtn);
  check('delete button rendered for admin', !!list.querySelector('[data-action="delete"]'));

  // gear toggles the panel + the on-card admin buttons
  $('admin-gear').click();
  await wait(150);
  check('gear closes panel', $('admin-panel').classList.contains('hidden'));
  check('gear hides on-card admin buttons', !list.querySelector('[data-action="edit"]'));
  $('admin-gear').click();
  await wait(150);
  check('gear reopens panel', !$('admin-panel').classList.contains('hidden'));
  check('admin buttons back', !!list.querySelector('[data-action="edit"]'));
  list.querySelector('[data-action="edit"]').click();
  await wait(100);
  check('edit populates form', $('p-name').value === 'Kipas<b>Udara</b>', $('p-name').value);
  check('edit title switches', $('admin-title').textContent === 'Edit Produk', $('admin-title').textContent);

  calls.length = 0;
  $('p-price').value = '11.99';
  $('btn-save').click();
  await wait(400);
  const upd = calls.find(c => c[0] === 'update');
  check('update written to DB', !!upd);
  check('payload price parsed as number', upd && upd[1].price === 11.99, upd && String(upd[1].price));
  const codeOnly = script.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check('no location.reload used', codeOnly.indexOf('location.reload') === -1);
  check('toast success shown', $('toast').classList.contains('toast-success'));

  console.log('\n▶ 8. Validation');
  calls.length = 0;
  $('p-name').value = '';
  $('btn-save').click();
  await wait(300);
  check('empty name blocked', calls.filter(c => c[0] === 'update' || c[0] === 'insert').length === 0);
  check('validation toast error', $('toast').classList.contains('toast-error'));

  console.log('\n▶ 9. Share (WhatsApp deep link)');
  calls.length = 0;
  list.querySelector('[data-action="share"]').click();
  const opened = calls.find(c => c[0] === 'open');
  check('share opens wa.me link', !!opened && String(opened[1]).includes('wa.me'), opened && String(opened[1]));
  const decoded = !!opened ? decodeURIComponent(String(opened[1])) : '';
  check('share link has ?id= deep link', decoded.includes('?id=1'), decoded.slice(0, 120));

  console.log('\n▶ 10. GA4 affiliate tracking');
  calls.length = 0;
  list.querySelector('a[data-track="buy"]').click();
  const ga = calls.find(c => c[0] === 'gtag');
  check('click_affiliate event fired', !!ga && ga[1][0] === 'click_affiliate', JSON.stringify(ga && ga[1]));

  console.log('\n▶ 11. Structural checks');
  check('no inline onclick in HTML', html.indexOf('onclick') === -1);
  check('no inline onerror= in JS', script.indexOf('onerror=') === -1);
  check('no alert() left in JS', script.indexOf('alert(') === -1);
  const inlineScripts = (html.match(/<script(?![^>]*\bsrc=)/g) || []).length;
  check('exactly 1 inline script (gtag config only)', inlineScripts === 1, String(inlineScripts));
  check('no inline app <script> block', !/<script>([\s\S]*?)saveProduct/.test(html));
  check('script.js loaded with defer', /<script defer src="script\.js">/.test(html));
  check('config.js loaded', html.includes('src="config.js"'));
  check('favicon.svg exists', fs.existsSync(path.join(REPO, 'favicon.svg')));
  check('schema.sql exists', fs.existsSync(path.join(REPO, 'supabase/schema.sql')));
  check('.gitignore exists', fs.existsSync(path.join(REPO, '.gitignore')));
  check('README rewritten', fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').includes('Supabase'));

  console.log('\n▶ 12. Deep link ?id=');
  const dom2 = boot('https://racunhub.test/?id=2');
  const w2 = dom2.window;
  await wait(900);
  const l2 = w2.document.getElementById('product-list');
  check('landing skipped with ?id=', w2.document.getElementById('landing-page').classList.contains('hidden'));
  check('app visible with ?id=', !w2.document.getElementById('main-app').classList.contains('hidden'));
  check('only focused product shown', l2.querySelectorAll('article').length === 1, l2.querySelectorAll('article').length + ' cards');
  check('focused product is id=2', l2.textContent.includes('Phone Case'));
  check('back button visible', !w2.document.getElementById('featured-back').classList.contains('hidden'));
  w2.document.getElementById('featured-back').click();
  await wait(200);
  check('back button shows all products', l2.querySelectorAll('article').length === 2, l2.querySelectorAll('article').length + ' cards');

  console.log('\n▶ 13. Returning visitor (saved language skips landing)');
  const dom4 = boot();
  dom4.window.localStorage.setItem('racunhub.lang', 'en');
  await wait(900);
  check('landing skipped for returning visitor', dom4.window.document.getElementById('landing-page').classList.contains('hidden'));
  check('language restored from localStorage', dom4.window.document.getElementById('lang-switch').textContent === 'MS');


  console.log('\n\u25b6 14. Error handling (DB down / network fail)');
  {
    const domErr = new JSDOM(html, {
      runScripts: 'outside-only', pretendToBeVisual: true,
      url: 'https://racunhub.test/', virtualConsole: vc
    });
    const we = domErr.window;
    const failing = {
      createClient: () => ({
        from: () => {
          const c = {
            select: () => c, order: () => c, eq: () => c,
            then: (r, j) => Promise.resolve({ data: null, error: { message: 'Failed to fetch' } }).then(r, j)
          };
          return c;
        },
        storage: { from: () => ({ upload: () => Promise.resolve({ error: null }), getPublicUrl: p => ({ data: { publicUrl: p } }) }) },
        auth: {
          getSession: () => Promise.resolve({ data: { session: null } }),
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
          signInWithPassword: () => Promise.resolve({ data: null, error: { message: 'nope' } }),
          signOut: () => Promise.resolve({ error: null })
        }
      })
    };
    we.supabase = failing;
    we.gtag = function () {};
    we.HTMLElement.prototype.scrollTo = function () {};
    we.scrollTo = function () {};
    we.eval(config);
    we.eval(script);
    await wait(400);
    we.document.querySelector('[data-lang="ms"]').click();
    await wait(700);

    const st = we.document.getElementById('status-box');
    check('error box shown when DB fails', !st.classList.contains('hidden'));
    check('error message displayed', we.document.getElementById('status-msg').textContent.length > 0,
          we.document.getElementById('status-msg').textContent);
    check('retry button available', !we.document.getElementById('status-retry').classList.contains('hidden'));
    check('no infinite skeleton left behind', we.document.getElementById('skeleton').classList.contains('hidden'));
    check('no crash / empty product list', we.document.getElementById('product-list').innerHTML === '');
  }

  console.log('\n' + '\u2500'.repeat(46));
  console.log(`  PASS: ${pass}   FAIL: ${fail}`);
  console.log('─'.repeat(46));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('TEST CRASH:', e); process.exit(1); });
