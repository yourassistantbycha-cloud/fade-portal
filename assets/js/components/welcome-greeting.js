/* Sapaan animasi "Welcome, ...!" di judul halaman, sekali setiap habis login. */
(function (root) {
  'use strict';

  var STYLE_ID = 'fade-welcome-style';
  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var css = document.createElement('style');
    css.id = STYLE_ID;
    css.textContent =
      '.fw-word{display:inline-block;opacity:0;transform:translateY(14px) scale(.96);filter:blur(4px);animation:fwIn .55s cubic-bezier(.2,.8,.2,1) forwards}' +
      '.fw-accent{background:linear-gradient(90deg,var(--accent,#f97316),#fbbf24,var(--accent,#f97316));background-size:200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:fwIn .55s cubic-bezier(.2,.8,.2,1) forwards,fwShine 1.6s linear .6s 2}' +
      '.fw-wave{display:inline-block;transform-origin:70% 70%;animation:fwIn .5s ease forwards,fwWave 1s ease-in-out .7s 2}' +
      '.fw-out{transition:opacity .35s ease,transform .35s ease;opacity:0!important;transform:translateY(-8px)}' +
      '.fw-final{animation:fwFinal .45s ease both}' +
      '@keyframes fwIn{to{opacity:1;transform:none;filter:none}}' +
      '@keyframes fwShine{to{background-position:-200% 0}}' +
      '@keyframes fwWave{0%,100%{transform:rotate(0)}20%{transform:rotate(16deg)}40%{transform:rotate(-8deg)}60%{transform:rotate(14deg)}80%{transform:rotate(-4deg)}}' +
      '@keyframes fwFinal{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}';
    document.head.appendChild(css);
  }

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function greetingFor(role, name) {
    if (role === 'admin') return 'Admin';
    if (role === 'sales_manager') return 'Sales Manager';
    return name || 'Sales';
  }

  // Tampil hanya pada pemuatan pertama setelah login (URL membawa ?t=... dari halaman login).
  function shouldPlay() {
    try {
      var t = new URLSearchParams(window.location.search).get('t');
      if (!t) return false;
      if (sessionStorage.getItem('fadeWelcomeShown') === t) return false;
      sessionStorage.setItem('fadeWelcomeShown', t);
      return true;
    } catch (e) { return false; }
  }

  function maybePlay(titleEl, role, name) {
    if (!titleEl || !shouldPlay()) return;
    var finalText = titleEl.textContent;
    var reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var who = greetingFor(role, name);
    injectStyle();
    titleEl.setAttribute('aria-label', 'Welcome, ' + who + '! ' + finalText);
    if (reduce) {
      titleEl.textContent = 'Welcome, ' + who + '!';
      setTimeout(function () { titleEl.textContent = finalText; titleEl.removeAttribute('aria-label'); }, 1800);
      return;
    }
    var words = ['Welcome,'].concat(who.split(' '));
    var html = words.map(function (w, i) {
      var isName = i > 0;
      var text = esc(w) + (i === words.length - 1 ? '!' : '');
      return '<span class="fw-word' + (isName ? ' fw-accent' : '') + '" style="animation-delay:' + (i * 0.12) + 's' + (isName ? ',' + (0.6 + i * 0.12) + 's' : '') + '">' + text + '</span>';
    }).join(' ') + ' <span class="fw-wave" style="opacity:0;animation-delay:' + (words.length * 0.12) + 's,' + (0.7 + words.length * 0.12) + 's" aria-hidden="true">👋</span>';
    titleEl.innerHTML = html;
    var holdMs = 2600 + words.length * 120;
    setTimeout(function () {
      if (!titleEl.querySelector('.fw-word')) { titleEl.removeAttribute('aria-label'); return; }
      titleEl.classList.add('fw-out');
      setTimeout(function () {
        // Judul bisa sudah diganti halaman lain selama animasi; pakai judul terbaru kalau ada.
        titleEl.classList.remove('fw-out');
        titleEl.textContent = titleEl.getAttribute('data-final-title') || finalText;
        titleEl.removeAttribute('data-final-title');
        titleEl.removeAttribute('aria-label');
        titleEl.classList.add('fw-final');
        setTimeout(function () { titleEl.classList.remove('fw-final'); }, 500);
      }, 360);
    }, holdMs);
  }

  root.FADE_WELCOME = { maybePlay: maybePlay };
})(typeof window !== 'undefined' ? window : this);
