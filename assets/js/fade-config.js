(function (root) {
  'use strict';

  // Isi dengan Project URL & Publishable key dari Supabase milik sendiri
  // (Project Settings > API Keys). Keduanya memang publik; JANGAN taruh secret/service_role di sini.
  root.FADE_CONFIG = {
    supabaseUrl: 'https://bclsuvwcpowlbydpgvzg.supabase.co',
    publishableKey: 'sb_publishable_ieKGGEnNwLwxuVem50h88g_0XKGA_Rz'
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
