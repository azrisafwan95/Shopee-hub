/* ============================================================
 * RacunHub — runtime config
 * ------------------------------------------------------------
 * SUPABASE_KEY ni adalah "publishable"/anon key — ia SENGAJA
 * direka untuk digunakan di frontend. Yang melindungi data
 * ialah ROW LEVEL SECURITY (RLS), bukan menyembunyikan key.
 *
 * Lihat supabase/schema.sql untuk setup RLS + policies.
 * ============================================================ */

window.RACUNHUB_CONFIG = {
    supabaseUrl: 'https://wzjucotepgqhcmgidgda.supabase.co',
    supabaseKey: 'sb_publishable_1zE-aPwB_AHU7hU_yaUI9Q_zWplLCSL',

    // How many product cards to render before the "Load more" button.
    pageSize: 24
};
