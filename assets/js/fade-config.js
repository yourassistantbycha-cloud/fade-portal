(function (root) {
  'use strict';

  // Isi dengan Project URL & Publishable key dari Supabase milik sendiri
  // (Project Settings > API Keys). Keduanya memang publik; JANGAN taruh secret/service_role di sini.
  root.FADE_CONFIG = {
    supabaseUrl: 'https://bclsuvwcpowlbydpgvzg.supabase.co',
    publishableKey: 'sb_publishable_ieKGGEnNwLwxuVem50h88g_0XKGA_Rz'
  };
  // Server sendiri (VPS Hostinger, sales.fadeintheclouds.com): runtime-config.js dibuat di server
  // dan berisi URL + anon key server tersebut. Di GitHub Pages file itu tidak ada, jadi tetap pakai Supabase cloud.
  if (root.FADE_RUNTIME_CONFIG && root.FADE_RUNTIME_CONFIG.supabaseUrl && root.FADE_RUNTIME_CONFIG.publishableKey) {
    root.FADE_CONFIG = {
      supabaseUrl: root.FADE_RUNTIME_CONFIG.supabaseUrl,
      publishableKey: root.FADE_RUNTIME_CONFIG.publishableKey
    };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
