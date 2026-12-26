/* ============================================================
 * RacunHub — semua logic aplikasi
 * ------------------------------------------------------------
 * Single source of truth. index.html hanya ada struktur + markup.
 * Tiada inline event handler dalam HTML, tiada `location.reload()`.
 * ============================================================ */
(function () {
    'use strict';

    /* ---------------------------------------------------------
     * 1. Config & Supabase client
     * ------------------------------------------------------- */
    var CONFIG = Object.assign({
        supabaseUrl: 'https://wzjucotepgqhcmgidgda.supabase.co',
        supabaseKey: 'sb_publishable_1zE-aPwB_AHU7hU_yaUI9Q_zWplLCSL',
        pageSize: 24
    }, window.RACUNHUB_CONFIG || {});

    if (!window.supabase) {
        document.addEventListener('DOMContentLoaded', function () {
            showStatus('Gagal load Supabase SDK. Cuba refresh halaman.', true);
        });
        return;
    }

    var sb = window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey);
    var PAGE_SIZE = Number(CONFIG.pageSize) || 24;

    var ALL_CATEGORY = '__all__';
    var BUCKET = 'product-image';
    var MAX_IMAGE_BYTES = 5 * 1024 * 1024;
    var ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    var FALLBACK_IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300">' +
        '<rect width="300" height="300" fill="#f3f4f6"/>' +
        '<text x="150" y="158" font-family="sans-serif" font-size="16" fill="#9ca3af" text-anchor="middle">Tiada Gambar</text>' +
        '</svg>'
    );

    /* ---------------------------------------------------------
     * 2. Translations
     * ------------------------------------------------------- */
    var i18n = {
        ms: {
            tagline: 'Pilihan Barang Viral & Berkualiti Shopee',
            search: 'Cari barang racun...',
            catAll: 'Semua',
            buy: 'BELI SEKARANG',
            shop: 'Lihat Store',
            sold: 'Terjual',
            category: 'Kategori',
            swipe: 'SWIPE',
            noItems: 'Tiada barang untuk masa ni.',
            shareMsg: 'Tengok barang ni kat RacunHub! Cun gila: ',
            loadMore: 'Muat lagi',
            endOfList: 'Itu semua barang buat masa ni.',
            featured: '📍 Pilihan Khas',
            showAll: '← Lihat semua barang',
            loadError: 'Tak dapat load barang dari server.',
            retry: 'Cuba lagi',
            adminLogin: 'Login Admin',
            login: 'LOGIN',
            logout: 'LOGOUT',
            loginFailed: 'Login gagal. Semak email & password.',
            loginMissing: 'Masukkan email dan password.',
            publish: 'Publish Barang',
            update: 'Update Produk',
            cancel: 'BATAL EDIT',
            addProduct: 'Tambah Produk',
            editProduct: 'Edit Produk',
            saved: 'Produk berjaya disimpan!',
            deleted: 'Produk dipadam.',
            needAuth: 'Sesi admin tamat. Sila login semula.',
            invalidImage: 'Hanya imej JPG/PNG/WEBP, maksimum 5MB.',
            invalidForm: 'Isi nama, harga jualan dan link produk.',
            uploadFailed: 'Gagal upload gambar.',
            countSuffix: 'barang'
        },
        en: {
            tagline: 'Curated Viral & Quality Shopee Finds',
            search: 'Search viral items...',
            catAll: 'All',
            buy: 'BUY NOW',
            shop: 'Visit Store',
            sold: 'Sold',
            category: 'Category',
            swipe: 'SWIPE',
            noItems: 'No items yet.',
            shareMsg: 'Check this out on RacunHub! So cool: ',
            loadMore: 'Load more',
            endOfList: "That's everything for now.",
            featured: '📍 Featured Pick',
            showAll: '← View all items',
            loadError: 'Could not load products from the server.',
            retry: 'Try again',
            adminLogin: 'Admin Login',
            login: 'LOGIN',
            logout: 'LOGOUT',
            loginFailed: 'Login failed. Check your email & password.',
            loginMissing: 'Please enter your email and password.',
            publish: 'Publish Item',
            update: 'Update Item',
            cancel: 'CANCEL EDIT',
            addProduct: 'Add Product',
            editProduct: 'Edit Product',
            saved: 'Product saved!',
            deleted: 'Product deleted.',
            needAuth: 'Admin session expired. Please log in again.',
            invalidImage: 'Only JPG/PNG/WEBP images, max 5MB.',
            invalidForm: 'Please fill in name, price and product link.',
            uploadFailed: 'Image upload failed.',
            countSuffix: 'items'
        }
    };

    function t(key) {
        return (i18n[state.lang] && i18n[state.lang][key]) || i18n.ms[key] || key;
    }

    /* ---------------------------------------------------------
     * 3. State
     * ------------------------------------------------------- */
    var state = {
        lang: readLang(),
        products: [],
        category: ALL_CATEGORY,
        query: '',
        focusId: null,
        shown: 0,
        user: null,
        editingId: null,
        adminOpen: false,
        loaded: false
    };

    function readLang() {
        try {
            var saved = localStorage.getItem('racunhub.lang');
            if (saved === 'ms' || saved === 'en') return saved;
        } catch (e) { /* storage disabled */ }
        var nav = (navigator.language || 'ms').toLowerCase();
        return nav.indexOf('en') === 0 ? 'en' : 'ms';
    }

    function saveLang(lang) {
        try { localStorage.setItem('racunhub.lang', lang); } catch (e) { /* ignore */ }
    }

    /* ---------------------------------------------------------
     * 4. Small helpers
     * ------------------------------------------------------- */
    function esc(value) {
        if (value === null || value === undefined) return '';
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /** Only allow http/https URLs to be used in href/src — blocks javascript: URLs. */
    function safeUrl(url) {
        if (!url) return '';
        var s = String(url).trim();
        if (/^https?:\/\//i.test(s)) return s;
        return '';
    }

    function num(value) {
        var n = parseFloat(value);
        return isFinite(n) ? n : 0;
    }

    function money(value) {
        return num(value).toFixed(2);
    }

    function $(id) { return document.getElementById(id); }

    var dom = {};

    /* ---------------------------------------------------------
     * 5. DOM references + static i18n
     * ------------------------------------------------------- */
    function cacheDom() {
        var ids = [
            'landing-page', 'landing-admin-email', 'landing-admin-pass', 'landing-admin-btn',
            'main-app', 'sidebar', 'sidebar-overlay', 'sidebar-toggle', 'category-list',
            'app-title', 'lang-switch', 'admin-gear', 'search-input', 'active-cat-label',
            'featured-back', 'admin-panel', 'admin-login-box', 'admin-email', 'admin-pass',
            'admin-login-btn', 'admin-form', 'admin-title', 'admin-logout', 'p-name',
            'p-price', 'p-original-price', 'p-sold', 'p-category', 'p-rating', 'p-image-file',
            'p-review', 'p-link', 'p-shop-link', 'btn-save', 'btn-cancel', 'skeleton',
            'status-box', 'status-msg', 'status-retry', 'product-list', 'load-more',
            'end-of-list', 'toast'
        ];
        ids.forEach(function (id) { dom[id] = $(id); });
    }

    function applyI18n() {
        document.documentElement.lang = state.lang;

        document.querySelectorAll('[data-i18n]').forEach(function (el) {
            var value = t(el.getAttribute('data-i18n'));
            if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
                el.placeholder = value;
            } else {
                el.textContent = value;
            }
        });

        document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
            el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
        });

        dom['lang-switch'].textContent = state.lang === 'ms' ? 'EN' : 'MS';
    }

    /* ---------------------------------------------------------
     * 6. Toast
     * ------------------------------------------------------- */
    var toastTimer = null;

    function toast(message, type) {
        var box = dom.toast;
        var inner = box.firstElementChild;
        inner.textContent = message;
        box.classList.remove('hidden', 'toast-error', 'toast-success');
        if (type === 'error') box.classList.add('toast-error');
        if (type === 'success') box.classList.add('toast-success');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { box.classList.add('hidden'); }, 3200);
    }

    /* ---------------------------------------------------------
     * 7. Product rendering
     * ------------------------------------------------------- */
    function renderCard(p) {
        var price = num(p.price);
        var original = num(p.original_price);
        var hasDiscount = original > price && price > 0;
        var discount = hasDiscount ? Math.round(((original - price) / original) * 100) : 0;
        var rating = num(p.rating);
        var sold = num(p.sold_count);

        var images = Array.isArray(p.images) && p.images.length
            ? p.images.filter(Boolean)
            : (p.image_url ? [p.image_url] : []);
        var gallery = images.length ? images : [''];

        var buyUrl = safeUrl(p.affiliate_url);
        var shopUrl = safeUrl(p.shop_url);
        var id = esc(p.id);
        var name = esc(p.name || '');

        var adminButtons = '';
        if (state.user && state.adminOpen) {
            adminButtons =
                '<div class="absolute top-2 right-2 flex gap-1 z-30">' +
                    '<button type="button" data-action="edit" data-id="' + id + '" aria-label="Edit produk"' +
                        ' class="bg-blue-600 text-white w-7 h-7 rounded-full text-[10px] font-bold shadow-lg">E</button>' +
                    '<button type="button" data-action="delete" data-id="' + id + '" aria-label="Padam produk"' +
                        ' class="bg-red-600 text-white w-7 h-7 rounded-full text-[10px] font-bold shadow-lg">X</button>' +
                '</div>';
        }

        var galleryHtml = gallery.map(function (src) {
            var finalSrc = safeUrl(src) || FALLBACK_IMG;
            return '<img src="' + esc(finalSrc) + '" alt="' + name + '" loading="lazy" decoding="async"' +
                ' class="w-full h-44 object-cover flex-shrink-0 snap-center">';
        }).join('');

        return '' +
        '<article class="relative bg-white rounded-3xl border border-gray-100 shadow-sm flex flex-col overflow-hidden transition-all active:scale-95">' +
            adminButtons +
            '<button type="button" data-action="share" data-id="' + id + '" aria-label="Kongsi produk"' +
                ' class="absolute top-2 left-2 bg-white/80 backdrop-blur-md p-2 rounded-full z-30 shadow-sm">' +
                '<svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">' +
                '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 100-2.684 3 3 0 000 2.684zm0 9.474a3 3 0 110-2.684 3 3 0 010 2.684z" />' +
                '</svg>' +
            '</button>' +
            (hasDiscount
                ? '<div class="absolute top-12 left-2 bg-red-500 text-white text-[9px] font-black px-2 py-1 rounded-lg z-20 shadow-sm">-' + discount + '%</div>'
                : '') +
            '<div class="relative w-full h-44 overflow-hidden">' +
                '<div class="flex overflow-x-auto snap-x snap-mandatory hide-scrollbar w-full h-full bg-gray-50">' + galleryHtml + '</div>' +
                (gallery.length > 1
                    ? '<div class="absolute bottom-2 right-2 bg-black/50 text-white text-[8px] font-bold px-2 py-0.5 rounded-full z-10">' + esc(t('swipe')) + '</div>'
                    : '') +
            '</div>' +
            '<div class="p-4 flex flex-col flex-grow">' +
                '<h2 class="text-[12px] font-bold text-gray-800 line-clamp-2 mb-1 h-8 leading-tight">' + name + '</h2>' +
                '<div class="flex items-center gap-1 mb-2 text-[9px] font-bold text-gray-400">⭐ ' + rating.toFixed(1) +
                    ' | ' + esc(t('sold')) + ' ' + sold + '</div>' +
                '<div class="mb-3">' +
                    (original > 0
                        ? '<p class="text-[10px] text-gray-400 line-through">RM' + money(original) + '</p>'
                        : '') +
                    '<p class="text-orange-600 font-black text-lg italic leading-tight">RM' + money(price) + '</p>' +
                '</div>' +
                (p.review_text
                    ? '<div class="bg-orange-50 p-2.5 rounded-2xl mb-4 border border-orange-100 text-[9px] text-orange-800 italic font-medium leading-relaxed">"' + esc(p.review_text) + '"</div>'
                    : '') +
                '<div class="space-y-2 mt-auto">' +
                    (buyUrl
                        ? '<a href="' + esc(buyUrl) + '" target="_blank" rel="noopener noreferrer sponsored"' +
                          ' data-track="buy" class="block w-full shopee-gradient text-white text-[10px] font-black py-3 rounded-xl text-center uppercase shadow-md">'
                          + esc(t('buy')) + '</a>'
                        : '') +
                    (shopUrl
                        ? '<a href="' + esc(shopUrl) + '" target="_blank" rel="noopener noreferrer"' +
                          ' data-track="shop" class="block w-full bg-gray-100 text-gray-500 text-[10px] font-bold py-2 rounded-xl text-center uppercase">'
                          + esc(t('shop')) + '</a>'
                        : '') +
                '</div>' +
            '</div>' +
        '</article>';
    }

    function getFiltered() {
        var q = state.query.trim().toLowerCase();

        return state.products.filter(function (p) {
            if (state.focusId && String(p.id) !== String(state.focusId)) return false;
            if (state.category !== ALL_CATEGORY && p.category !== state.category) return false;
            if (q) {
                var haystack = ((p.name || '') + ' ' + (p.category || '') + ' ' + (p.review_text || '')).toLowerCase();
                if (haystack.indexOf(q) === -1) return false;
            }
            return true;
        });
    }

    function renderList() {
        /* Tunggu data sampai dulu — jangan replace skeleton dengan senarai kosong */
        if (!state.loaded) {
            dom.skeleton.classList.remove('hidden');
            return;
        }

        var filtered = getFiltered();
        var list = dom['product-list'];

        dom.skeleton.classList.add('hidden');

        if (!filtered.length) {
            list.innerHTML = '<p class="col-span-2 text-center text-gray-400 py-20 text-xs italic">' + esc(t('noItems')) + '</p>';
            dom['load-more'].classList.add('hidden');
            dom['end-of-list'].classList.add('hidden');
            updateCategoryLabel(filtered.length);
            return;
        }

        list.innerHTML = filtered.slice(0, state.shown).map(renderCard).join('');

        var hasMore = filtered.length > state.shown;
        dom['load-more'].classList.toggle('hidden', !hasMore);
        dom['end-of-list'].classList.toggle('hidden', hasMore);

        updateCategoryLabel(filtered.length);
    }

    function updateCategoryLabel(count) {
        var label = state.focusId
            ? t('featured')
            : (state.category === ALL_CATEGORY ? t('catAll') : state.category);
        dom['active-cat-label'].textContent = t('category') + ': ' + label + ' · ' + count + ' ' + t('countSuffix');
        dom['featured-back'].classList.toggle('hidden', !state.focusId);
    }

    function renderCategories() {
        var cats = [ALL_CATEGORY];
        state.products.forEach(function (p) {
            if (p.category && cats.indexOf(p.category) === -1) cats.push(p.category);
        });

        dom['category-list'].innerHTML = cats.map(function (cat) {
            var label = cat === ALL_CATEGORY ? t('catAll') : cat;
            var active = state.category === cat;
            return '<button type="button" data-category="' + esc(cat) + '" aria-pressed="' + (active ? 'true' : 'false') + '"' +
                ' class="text-left py-3.5 px-5 rounded-2xl text-[11px] font-bold uppercase ' +
                (active ? 'bg-orange-600 text-white shadow-lg' : 'bg-gray-50 text-gray-500') + '">' +
                esc(label) + '</button>';
        }).join('');
    }

    /* ---------------------------------------------------------
     * 8. Data loading
     * ------------------------------------------------------- */
    function showStatus(message, allowRetry) {
        dom.skeleton.classList.add('hidden');
        dom['product-list'].innerHTML = '';
        dom['status-msg'].textContent = message;
        dom['status-retry'].classList.toggle('hidden', !allowRetry);
        dom['status-box'].classList.remove('hidden');
    }

    function hideStatus() {
        dom['status-box'].classList.add('hidden');
    }

    async function loadProducts() {
        hideStatus();
        dom.skeleton.classList.remove('hidden');

        var result = await sb.from('products').select('*').order('id', { ascending: false });

        if (result.error || !result.data) {
            state.loaded = true;
            showStatus(t('loadError') + (result.error ? ' (' + result.error.message + ')' : ''), true);
            return;
        }

        state.products = result.data;
        state.shown = PAGE_SIZE;
        state.loaded = true;
        renderCategories();
        renderList();
    }

    /* ---------------------------------------------------------
     * 9. Auth (Supabase Auth — no password in the frontend)
     * ------------------------------------------------------- */
    async function handleLogin(email, password) {
        email = (email || '').trim();
        password = password || '';

        if (!email || !password) {
            toast(t('loginMissing'), 'error');
            return false;
        }

        var result = await sb.auth.signInWithPassword({ email: email, password: password });

        if (result.error || !result.data || !result.data.user) {
            toast(t('loginFailed'), 'error');
            return false;
        }

        /* Set terus — jangan bergantung semata-mata pada event onAuthStateChange */
        state.user = result.data.user;
        updateAuthUI();

        toast(t('adminLogin') + ' ✓', 'success');
        return true;
    }

    function updateAuthUI() {
        var signedIn = !!state.user;
        dom['admin-gear'].classList.toggle('hidden', !signedIn);
        dom['admin-login-box'].classList.toggle('hidden', signedIn);
        dom['admin-form'].classList.toggle('hidden', !signedIn);

        if (!signedIn) {
            state.adminOpen = false;
            state.editingId = null;
            dom['admin-panel'].classList.add('hidden');
            resetAdminForm();
        } else if (state.adminOpen) {
            dom['admin-panel'].classList.remove('hidden');
        }

        renderList();
    }

    async function logout() {
        await sb.auth.signOut();
        state.user = null;
        state.adminOpen = false;
        dom['admin-panel'].classList.add('hidden');
        resetAdminForm();
        renderList();
        toast(t('logout'));
    }

    /* ---------------------------------------------------------
     * 10. Admin CRUD
     * ------------------------------------------------------- */
    function resetAdminForm() {
        state.editingId = null;
        dom['admin-title'].textContent = t('addProduct');
        dom['btn-save'].textContent = t('publish');
        dom['btn-cancel'].classList.add('hidden');

        ['p-name', 'p-price', 'p-original-price', 'p-sold', 'p-category', 'p-review',
         'p-link', 'p-shop-link', 'p-image-file'].forEach(function (id) {
            dom[id].value = '';
        });
        dom['p-rating'].value = '5';
    }

    function prepareEdit(id) {
        var p = state.products.find(function (item) { return String(item.id) === String(id); });
        if (!p) return;

        state.editingId = p.id;
        dom['admin-title'].textContent = t('editProduct');
        dom['btn-save'].textContent = t('update');
        dom['btn-cancel'].classList.remove('hidden');

        dom['p-name'].value = p.name || '';
        dom['p-price'].value = p.price ?? '';
        dom['p-original-price'].value = p.original_price ?? '';
        dom['p-sold'].value = p.sold_count ?? 0;
        dom['p-category'].value = p.category || '';
        dom['p-rating'].value = String(num(p.rating) || 5);
        dom['p-review'].value = p.review_text || '';
        dom['p-link'].value = p.affiliate_url || '';
        dom['p-shop-link'].value = p.shop_url || '';

        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    async function uploadImage(file) {
        var ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
        var path = Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '.' + ext;

        var result = await sb.storage.from(BUCKET).upload(path, file, { cacheControl: '3600', upsert: false });
        if (result.error) throw new Error(result.error.message);

        var url = sb.storage.from(BUCKET).getPublicUrl(path);
        return url.data.publicUrl;
    }

    async function saveProduct() {
        if (!state.user) {
            toast(t('needAuth'), 'error');
            return;
        }

        var name = dom['p-name'].value.trim();
        var price = parseFloat(dom['p-price'].value);
        var link = dom['p-link'].value.trim();

        if (!name || !isFinite(price) || price < 0 || !safeUrl(link)) {
            toast(t('invalidForm'), 'error');
            return;
        }

        var files = Array.from(dom['p-image-file'].files || []);
        for (var i = 0; i < files.length; i++) {
            if (ALLOWED_IMAGE_TYPES.indexOf(files[i].type) === -1 || files[i].size > MAX_IMAGE_BYTES) {
                toast(t('invalidImage'), 'error');
                return;
            }
        }

        var btn = dom['btn-save'];
        var originalLabel = btn.textContent;
        btn.disabled = true;
        btn.textContent = '⏳ ...';

        try {
            var images = [];
            for (var j = 0; j < files.length; j++) {
                images.push(await uploadImage(files[j]));
            }

            if (!images.length && state.editingId) {
                var existing = state.products.find(function (item) { return String(item.id) === String(state.editingId); });
                images = (existing && Array.isArray(existing.images)) ? existing.images : (existing && existing.image_url ? [existing.image_url] : []);
            }

            var payload = {
                name: name,
                price: price,
                original_price: parseFloat(dom['p-original-price'].value) || null,
                sold_count: parseInt(dom['p-sold'].value, 10) || 0,
                category: dom['p-category'].value.trim() || 'Lain-lain',
                rating: num(dom['p-rating'].value) || 5,
                review_text: dom['p-review'].value.trim(),
                image_url: images[0] || null,
                images: images,
                affiliate_url: link,
                shop_url: dom['p-shop-link'].value.trim() || null
            };

            var result = state.editingId
                ? await sb.from('products').update(payload).eq('id', state.editingId)
                : await sb.from('products').insert([payload]);

            if (result.error) throw new Error(result.error.message);

            resetAdminForm();
            await loadProducts();
            toast(t('saved'), 'success');
        } catch (err) {
            toast((err && err.message) || t('uploadFailed'), 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = state.editingId ? t('update') : t('publish');
        }
    }

    async function deleteProduct(id) {
        if (!state.user) {
            toast(t('needAuth'), 'error');
            return;
        }
        if (!confirm('Padam produk ini?')) return;

        var result = await sb.from('products').delete().eq('id', id);
        if (result.error) {
            toast(result.error.message, 'error');
            return;
        }
        toast(t('deleted'), 'success');
        await loadProducts();
    }

    /* ---------------------------------------------------------
     * 11. Share
     * ------------------------------------------------------- */
    function shareProduct(id) {
        var p = state.products.find(function (item) { return String(item.id) === String(id); });
        if (!p) return;

        var url = window.location.origin + window.location.pathname + '?id=' + encodeURIComponent(p.id);
        var text = t('shareMsg') + (p.name || '') + '\n\n' + url;

        if (navigator.share) {
            navigator.share({ title: 'RacunHub', text: text, url: url }).catch(function () { /* user cancelled */ });
            return;
        }
        window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
    }

    /* ---------------------------------------------------------
     * 12. UI wiring
     * ------------------------------------------------------- */
    function openSidebar(open) {
        dom.sidebar.classList.toggle('sidebar-hidden', !open);
        dom.sidebar.classList.toggle('sidebar-visible', open);
        dom['sidebar-overlay'].classList.toggle('hidden', !open);
        dom.sidebar.setAttribute('aria-hidden', open ? 'false' : 'true');
        dom['sidebar-toggle'].setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    function setLang(lang) {
        if (lang !== 'ms' && lang !== 'en') return;
        state.lang = lang;
        saveLang(lang);
        applyI18n();
        renderCategories();
        renderList();
        if (state.editingId) prepareEdit(state.editingId);
    }

    function enterApp(lang) {
        if (lang) setLang(lang);

        dom['landing-page'].style.opacity = '0';
        setTimeout(function () {
            dom['landing-page'].classList.add('hidden');
            dom['main-app'].classList.remove('hidden');
        }, 400);

        loadProducts();
    }

    function wireEvents() {
        /* --- landing page --- */
        document.querySelectorAll('[data-lang]').forEach(function (btn) {
            btn.addEventListener('click', function () { enterApp(btn.getAttribute('data-lang')); });
        });

        dom['landing-admin-btn'].addEventListener('click', async function () {
            var ok = await handleLogin(dom['landing-admin-email'].value, dom['landing-admin-pass'].value);
            if (ok) {
                state.adminOpen = true;
                enterApp(state.lang);
                dom['admin-panel'].classList.remove('hidden');
            }
        });

        /* --- header --- */
        dom['sidebar-toggle'].addEventListener('click', function () {
            openSidebar(dom.sidebar.classList.contains('sidebar-hidden'));
        });

        dom['sidebar-overlay'].addEventListener('click', function () { openSidebar(false); });

        dom['lang-switch'].addEventListener('click', function () {
            setLang(state.lang === 'ms' ? 'en' : 'ms');
        });

        dom['app-title'].addEventListener('click', function () {
            state.category = ALL_CATEGORY;
            state.query = '';
            state.focusId = null;
            dom['search-input'].value = '';
            renderCategories();
            renderList();
        });

        dom['admin-gear'].addEventListener('click', function () {
            state.adminOpen = !state.adminOpen;
            dom['admin-panel'].classList.toggle('hidden', !state.adminOpen);
            if (!state.adminOpen) resetAdminForm();
            renderList();
        });

        dom['featured-back'].addEventListener('click', function () {
            state.focusId = null;
            var url = new URL(window.location.href);
            url.searchParams.delete('id');
            window.history.replaceState({}, '', url);
            renderList();
        });

        /* --- search (debounced) --- */
        var searchTimer = null;
        dom['search-input'].addEventListener('input', function (e) {
            var value = e.target.value;
            clearTimeout(searchTimer);
            searchTimer = setTimeout(function () {
                state.query = value;
                state.shown = PAGE_SIZE;
                renderList();
            }, 250);
        });

        /* --- categories (delegated) --- */
        dom['category-list'].addEventListener('click', function (e) {
            var btn = e.target.closest('[data-category]');
            if (!btn) return;
            state.category = btn.getAttribute('data-category');
            state.shown = PAGE_SIZE;
            renderCategories();
            renderList();
            openSidebar(false);
        });

        /* --- product card actions (delegated) --- */
        dom['product-list'].addEventListener('click', function (e) {
            var btn = e.target.closest('[data-action]');
            if (!btn) return;
            var action = btn.getAttribute('data-action');
            var id = btn.getAttribute('data-id');

            if (action === 'share') shareProduct(id);
            if (action === 'edit') prepareEdit(id);
            if (action === 'delete') deleteProduct(id);
        });

        /* --- image fallback (error does not bubble, so capture) --- */
        dom['product-list'].addEventListener('error', function (e) {
            var img = e.target;
            if (img && img.tagName === 'IMG' && !img.dataset.fallback) {
                img.dataset.fallback = '1';
                img.src = FALLBACK_IMG;
            }
        }, true);

        /* --- affiliate click tracking (GA4) --- */
        dom['product-list'].addEventListener('click', function (e) {
            var link = e.target.closest('a[data-track]');
            if (!link || typeof window.gtag !== 'function') return;

            var card = link.closest('article');
            var heading = card ? card.querySelector('h2') : null;

            window.gtag('event', 'click_affiliate', {
                link_type: link.getAttribute('data-track'),
                item_name: heading ? heading.textContent : ''
            });
        });

        /* --- load more --- */
        dom['load-more'].addEventListener('click', function () {
            state.shown += PAGE_SIZE;
            renderList();
        });

        /* --- status retry --- */
        dom['status-retry'].addEventListener('click', function () { loadProducts(); });

        /* --- admin auth --- */
        dom['admin-login-btn'].addEventListener('click', async function () {
            var ok = await handleLogin(dom['admin-email'].value, dom['admin-pass'].value);
            if (ok) {
                state.adminOpen = true;
                dom['admin-panel'].classList.remove('hidden');
                dom['admin-email'].value = '';
                dom['admin-pass'].value = '';
            }
        });

        dom['admin-logout'].addEventListener('click', function () { logout(); });

        dom['btn-save'].addEventListener('click', function () { saveProduct(); });

        dom['btn-cancel'].addEventListener('click', function () {
            resetAdminForm();
            renderList();
        });

        /* --- enter key submits the admin login form --- */
        [dom['admin-email'], dom['admin-pass'], dom['landing-admin-email'], dom['landing-admin-pass']]
            .forEach(function (input) {
                input.addEventListener('keydown', function (e) {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        (input === dom['admin-email'] || input === dom['admin-pass'])
                            ? dom['admin-login-btn'].click()
                            : dom['landing-admin-btn'].click();
                    }
                });
            });
    }

    /* ---------------------------------------------------------
     * 13. Boot
     * ------------------------------------------------------- */
    function init() {
        cacheDom();
        applyI18n();
        wireEvents();

        /* Deep link: ?id=123 -> jump straight to that product, skip landing */
        var params = new URLSearchParams(window.location.search);
        var focusId = params.get('id');
        if (focusId) {
            state.focusId = focusId;
            dom['landing-page'].classList.add('hidden');
            dom['main-app'].classList.remove('hidden');
            loadProducts();
        } else {
            /* Returning visitor with a saved language skips the landing screen */
            try {
                if (localStorage.getItem('racunhub.lang')) {
                    dom['landing-page'].classList.add('hidden');
                    dom['main-app'].classList.remove('hidden');
                    loadProducts();
                }
            } catch (e) { /* storage disabled */ }
        }

        /* Auth state */
        sb.auth.getSession().then(function (r) {
            state.user = r.data && r.data.session ? r.data.session.user : null;
            updateAuthUI();
        });

        sb.auth.onAuthStateChange(function (event, session) {
            var previous = state.user;
            state.user = session ? session.user : null;

            if (event === 'SIGNED_IN' && !previous) {
                state.adminOpen = true;
                dom['admin-panel'].classList.remove('hidden');
            }

            updateAuthUI();
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
