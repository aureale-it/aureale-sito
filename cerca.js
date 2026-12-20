/* AUREALE – ricerca nel sito (nessuna dipendenza, funziona su GitHub Pages) */
(function () {
  "use strict";
  if (window.__aurealeCerca) return;
  window.__aurealeCerca = true;

  var CACHE_KEY = "aureale-cerca-v1", CACHE_MS = 12 * 3600 * 1000;
  var ESCLUDI = /(^|\/)(404|osservatorio-[^/]*|grazie|privacy|cookie)[^/]*$/i;
  var CHIPS = ["Effetto rasato", "Effetto densità", "Cicatrici", "Sopracciglia", "Labbra", "Sedute", "Corsi di formazione", "Contatti"];
  var index = null, loading = null, built = false;
  var BASE = (function () { var s = document.currentScript || document.querySelector('script[src*="cerca.js"]'); try { return new URL("./", s.src).href; } catch (e) { return new URL("./", location.href).href; } })();

  function norm(s) {
    return (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  }
  function stem(w) { return w.length >= 5 ? w.slice(0, -1) : w; }
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ---------- indice ---------- */
  function readCache() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (c && Date.now() - c.t < CACHE_MS && c.d && c.d.length) return c.d;
    } catch (e) {}
    return null;
  }
  function writeCache(d) { try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {} }

  function listaPagine() {
    return fetch(BASE + "sitemap.xml", { credentials: "same-origin" }).then(function (r) {
      if (!r.ok) throw 0; return r.text();
    }).then(function (x) {
      var urls = [], re = /<loc>\s*([^<\s]+)\s*<\/loc>/g, m;
      while ((m = re.exec(x))) urls.push(m[1]);
      if (!urls.length) throw 0; return urls;
    }).catch(function () {
      var set = {}; document.querySelectorAll("header nav a[href], footer a[href]").forEach(function (a) {
        var u = new URL(a.getAttribute("href"), location.href); u.hash = "";
        if (u.origin === location.origin && /\.html$|\/$/.test(u.pathname)) set[new URL(u.pathname.split("/").pop() || "./", BASE).href] = 1;
      }); return Object.keys(set);
    }).then(function (urls) {
      var out = {};
      urls.forEach(function (u) {
        try { var pn = new URL(u, BASE).pathname, file = pn.split("/").pop(); if (ESCLUDI.test(pn)) return;
          out[new URL(file || "./", BASE).href] = 1; } catch (e) {}
      });
      return Object.keys(out);
    });
  }

  function estrai(url, html) {
    var d = new DOMParser().parseFromString(html, "text/html");
    var robots = d.querySelector('meta[name="robots"]');
    if (robots && /noindex/i.test(robots.content)) return null;
        var title = (d.title || "").replace(/\s*[|–—-]\s*AUREALE.*$/i, "").trim();
    var h1 = d.querySelector("h1"); var h1t = h1 ? h1.textContent.replace(/\s+/g, " ").trim() : "";
    var desc = (d.querySelector('meta[name="description"]') || {}).content || "";
    d.querySelectorAll("script,style,noscript,header,footer,nav,svg,form,.hsocm,#xmasw,#xmas,.bar2,[aria-hidden='true']").forEach(function (n) { n.remove(); });
    d.querySelectorAll("p,li,h1,h2,h3,h4,h5,div,section,a,button,summary,td,th,br,span,label").forEach(function (n) { n.insertAdjacentText("beforeend", " "); });
    var h2 = []; d.querySelectorAll("h2,h3,summary").forEach(function (n) { var t = n.textContent.replace(/\s+/g, " ").trim(); if (t) h2.push(t); });
    var root = d.querySelector("main") || d.body;
    var text = ((root && root.textContent) || "").replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
    if (!title && !h1t) return null;
    return { u: url.slice(BASE.length) || "./", t: title || h1t, h: h1t, d: desc, s: h2.join(" · "), x: text.slice(0, 9000) };
  }

  function costruisci(onProgress) {
    if (index) return Promise.resolve(index);
    if (loading) return loading;
    var c = readCache();
    if (c) { index = prepara(c); return Promise.resolve(index); }
    loading = listaPagine().then(function (urls) {
      var done = 0, res = [];
      return Promise.all(urls.map(function (u) {
        return fetch(u, { credentials: "same-origin" }).then(function (r) { return r.ok ? r.text() : ""; })
          .then(function (h) { if (h) { var e = estrai(u, h); if (e) res.push(e); } })
          .catch(function () {})
          .then(function () { done++; if (onProgress) onProgress(done, urls.length); });
      })).then(function () {
        var seen = {}; res = res.filter(function (p) { if (seen[p.u]) return false; seen[p.u] = 1; return true; });
        if (res.length) writeCache(res);
        index = prepara(res); return index;
      });
    });
    return loading;
  }
  function prepara(list) {
    return list.map(function (p) {
      return { p: p, nt: norm(p.t + " " + p.h), nd: norm(p.d), ns: norm(p.s), nx: norm(p.x) };
    });
  }

  /* ---------- ricerca ---------- */
  function cerca(q) {
    var toks = norm(q).split(" ").filter(Boolean);
    if (!toks.length || !index) return [];
    var stems = toks.map(stem);
    var out = [];
    index.forEach(function (e) {
      var score = 0, ok = true;
      stems.forEach(function (st) {
        var s = 0;
        if (e.nt.indexOf(st) > -1) s += 12;
        if (e.ns.indexOf(st) > -1) s += 6;
        if (e.nd.indexOf(st) > -1) s += 4;
        var n = 0, i = -1; while (n < 6 && (i = e.nx.indexOf(st, i + 1)) > -1) n++;
        s += n;
        if (!s) ok = false; score += s;
      });
      if (!ok) return;
      var fr = norm(q); if (e.nt.indexOf(fr) > -1) score += 20; else if (e.nx.indexOf(fr) > -1) score += 6;
      out.push({ e: e, score: score });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, 12);
  }
  function estratto(p, q) {
    var toks = norm(q).split(" ").filter(Boolean).map(stem), txt = p.x || p.d, low = txt.toLowerCase();
    var pos = -1;
    for (var i = 0; i < toks.length && pos < 0; i++) { pos = low.normalize("NFD").replace(/[̀-ͯ]/g, "").indexOf(toks[i]); }
    if (pos < 0) return esc((p.d || txt).slice(0, 150)) + ((p.d || txt).length > 150 ? "…" : "");
    var a = Math.max(0, pos - 55), b = Math.min(txt.length, pos + 120);
    if (a > 0) { var sp = txt.indexOf(" ", a); if (sp > -1 && sp < pos) a = sp + 1; }
    if (b < txt.length) { var sp2 = txt.lastIndexOf(" ", b); if (sp2 > pos) b = sp2; }
    var sn = txt.slice(a, b);
    sn = esc(sn);
    toks.forEach(function (t) {
      var re = new RegExp("(" + t.split("").map(function (ch) { return ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("[\\u0300-\\u036f]*") + "\\w*)", "ig");
      sn = sn.replace(re, "<mark>$1</mark>");
    });
    return (a > 0 ? "…" : "") + sn + (b < txt.length ? "…" : "");
  }

  /* ---------- interfaccia ---------- */
  var css = '' +
    '.cr-btn{display:flex;align-items:center;gap:.7rem;flex:1 1 170px;min-width:0;height:46px;padding:0 1rem;border-radius:999px;background:#fff;border:1.5px solid #B8924F;color:#6b675f;cursor:text;font:500 .95rem/1 Montserrat,system-ui,sans-serif;text-align:left;box-shadow:0 2px 10px rgba(0,0,0,.25);transition:box-shadow .2s,border-color .2s}' +
    '.cr-btn:hover,.cr-btn:focus-visible{border-color:#D4B070;box-shadow:0 0 0 3px rgba(212,176,112,.35)}' +
    '.cr-btn svg{width:20px;height:20px;flex:none;color:#B8924F}' +
    '.cr-btn b{font-weight:600;color:#1B1C1E;white-space:nowrap}.cr-btn i{font-style:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:none}' +
    '@media(min-width:901px){.cr-btn{order:1;flex:1 1 260px;max-width:380px;margin:0 1.2rem}.cr-btn i{display:inline}header .bar .hsoc{order:2}header .bar nav{order:3}}' +
    '@media(max-width:900px){.cr-btn{order:3}header .bar nav{order:4}}' +
    '#cr-ov{position:fixed;inset:0;z-index:2147483647;background:rgba(15,15,16,.72);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);display:none;align-items:flex-start;justify-content:center;padding:6vh 1rem 1rem}' +
    '#cr-ov.on{display:flex}' +
    '#cr-box{width:100%;max-width:680px;max-height:86vh;display:flex;flex-direction:column;background:#fff;color:#1B1C1E;border:1px solid #B8924F;border-radius:10px;box-shadow:0 24px 60px rgba(0,0,0,.45);font-family:Montserrat,system-ui,sans-serif;overflow:hidden}' +
    '#cr-top{display:flex;align-items:center;gap:.6rem;padding:.9rem 1rem;border-bottom:1px solid #E6DFD0}' +
    '#cr-top svg{width:22px;height:22px;flex:none;color:#B8924F}' +
    '#cr-q{flex:1;min-width:0;border:0;outline:0;font:500 1.05rem/1.4 Montserrat,system-ui,sans-serif;color:#1B1C1E;background:transparent;padding:.35rem 0}' +
    '#cr-q::placeholder{color:#8a867d}#cr-q::-webkit-search-cancel-button{display:none}' +
    '#cr-x{border:0;background:transparent;color:#6b675f;font:600 .78rem Montserrat,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;padding:.5rem}' +
    '#cr-res{overflow:auto;padding:.4rem 0 .8rem;-webkit-overflow-scrolling:touch}' +
    '#cr-res a{display:block;padding:.8rem 1.2rem;text-decoration:none;color:inherit;border-left:3px solid transparent}' +
    '#cr-res a:hover,#cr-res a:focus-visible,#cr-res a.sel{background:#FAF6EC;border-left-color:#B8924F;outline:0}' +
    '#cr-res .t{display:block;font-weight:600;font-size:1rem;color:#1B1C1E}' +
    '#cr-res .s{display:block;margin-top:.2rem;font-size:.86rem;line-height:1.55;color:#6b675f}' +
    '#cr-res mark{background:#F3E6C4;color:inherit;padding:0 .1em;border-radius:2px}' +
    '#cr-msg{padding:1.1rem 1.3rem;font-size:.92rem;line-height:1.6;color:#6b675f}' +
    '#cr-msg a{color:#8F6B30;font-weight:600}' +
    '#cr-chips{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.8rem}' +
    '#cr-chips button{border:1px solid #B8924F;background:#fff;color:#1B1C1E;border-radius:999px;padding:.4rem .9rem;font:500 .85rem Montserrat,system-ui,sans-serif;cursor:pointer}' +
    '#cr-chips button:hover{background:#FAF6EC}' +
    '@media(max-width:600px){#cr-ov{padding:0}#cr-box{max-width:none;max-height:100vh;height:100%;border-radius:0;border:0}}';

  var LENTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>';
  var ov, q, res, btn, lastFocus, sel = -1;

  function crea() {
    if (built) return; built = true;
    var st = document.createElement("style"); st.id = "crcss"; st.textContent = css; document.head.appendChild(st);
    ov = document.createElement("div"); ov.id = "cr-ov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Cerca nel sito");
    ov.innerHTML = '<div id="cr-box"><div id="cr-top">' + LENTE + '<input id="cr-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Cerca un argomento, ad esempio cicatrici" aria-label="Cerca nel sito"><button id="cr-x" type="button">Chiudi</button></div><div id="cr-res" aria-live="polite"></div></div>';
    document.body.appendChild(ov);
    q = ov.querySelector("#cr-q"); res = ov.querySelector("#cr-res");
    ov.addEventListener("mousedown", function (e) { if (e.target === ov) chiudi(); });
    ov.querySelector("#cr-x").addEventListener("click", chiudi);
    var t; q.addEventListener("input", function () { clearTimeout(t); t = setTimeout(aggiorna, 120); });
    q.addEventListener("keydown", function (e) {
      var as = res.querySelectorAll("a"); if (!as.length) return;
      if (e.key === "ArrowDown") { e.preventDefault(); muovi(1, as); }
      else if (e.key === "ArrowUp") { e.preventDefault(); muovi(-1, as); }
      else if (e.key === "Enter") { var a = as[sel >= 0 ? sel : 0]; if (a) location.href = a.href; }
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && ov.classList.contains("on")) chiudi(); });
  }
  function muovi(d, as) { sel = (sel + d + as.length) % as.length; as.forEach(function (a, i) { a.classList.toggle("sel", i === sel); }); as[sel].scrollIntoView({ block: "nearest" }); }

  function iniziale() {
    res.innerHTML = '<div id="cr-msg">Scrivi la parola che ti interessa, oppure scegli un argomento.<div id="cr-chips">' +
      CHIPS.map(function (c) { return '<button type="button">' + esc(c) + '</button>'; }).join("") + '</div></div>';
    res.querySelectorAll("#cr-chips button").forEach(function (b) { b.addEventListener("click", function () { q.value = b.textContent; aggiorna(); q.focus(); }); });
  }
  function aggiorna() {
    var v = q.value.trim(); sel = -1;
    if (v.length < 2) { iniziale(); return; }
    if (!index) { res.innerHTML = '<div id="cr-msg">Preparo la ricerca…</div>'; costruisci().then(aggiorna); return; }
    var r = cerca(v);
    if (!r.length) { res.innerHTML = '<div id="cr-msg">Nessun risultato per «' + esc(v) + '». Prova con una parola più semplice, oppure <a href="./#contatti">scrivimi</a>: ti rispondo io.</div>'; return; }
    res.innerHTML = r.map(function (o) {
      var p = o.e.p; return '<a href="' + esc(p.u) + '"><span class="t">' + esc(p.t) + '</span><span class="s">' + estratto(p, v) + '</span></a>';
    }).join("");
    try { if (window.umami && umami.track) umami.track("ricerca-sito"); } catch (e) {}
  }
  function apri() {
    crea(); lastFocus = document.activeElement; ov.classList.add("on"); document.documentElement.style.overflow = "hidden";
    q.value = ""; iniziale(); q.focus(); costruisci();
  }
  function chiudi() { ov.classList.remove("on"); document.documentElement.style.overflow = ""; if (lastFocus && lastFocus.focus) lastFocus.focus(); }

  function monta() {
    ordinaSocial();
    var bar = document.querySelector("header .bar"); if (!bar || document.getElementById("cr-open")) return;
    btn = document.createElement("button"); btn.type = "button"; btn.id = "cr-open"; btn.className = "cr-btn";
    btn.setAttribute("aria-label", "Cerca nel sito"); btn.innerHTML = LENTE + "<b>Cerca nel sito</b><i>es. cicatrici, sedute, corsi</i>";
    var st = document.createElement("style"); st.textContent = css.split("#cr-ov")[0]; document.head.appendChild(st);
    var anchor = bar.querySelector("label.bg") || bar.querySelector("nav");
    bar.insertBefore(btn, anchor);
    btn.addEventListener("click", apri);
    document.addEventListener("keydown", function (e) {
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "") && !(ov && ov.classList.contains("on"))) { e.preventDefault(); apri(); }
    });
  }



  /* ---------- link con #ancora: arrivare davvero alla sezione (es. Contatti) ---------- */
  (function () {
    var active = false, stopT;
    function target() {
      var h = location.hash; if (!h || h.length < 2) return null;
      try { return document.getElementById(decodeURIComponent(h.slice(1))); } catch (e) { return null; }
    }
    function vai() {
      var el = target(); if (!el) return;
      var hd = document.querySelector("header"), off = hd ? hd.getBoundingClientRect().height : 0;
      var y = el.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop) - off - 6;
      var de = document.documentElement, p = de.style.scrollBehavior; de.style.scrollBehavior = "auto";
      window.scrollTo(0, Math.max(0, y)); de.style.scrollBehavior = p;
    }
    function stop() { active = false; clearTimeout(stopT); }
    function start() {
      if (!target()) return;
      active = true; clearTimeout(stopT); stopT = setTimeout(stop, 5000);
      document.querySelectorAll('img[loading="lazy"]').forEach(function (i) { i.loading = "eager"; });
      vai();
    }
    ["wheel", "touchstart", "keydown", "mousedown"].forEach(function (ev) { window.addEventListener(ev, stop, { passive: true }); });
    document.addEventListener("load", function () { if (active) vai(); }, true);
    window.addEventListener("load", function () { if (active) { vai(); setTimeout(function () { if (active) vai(); }, 700); setTimeout(function () { if (active) vai(); }, 1800); } });
    window.addEventListener("hashchange", start);
    start();
  })();
  /* ---------- ordine icone social: Instagram, Facebook, YouTube, TikTok ---------- */
  function ordinaSocial() {
    document.querySelectorAll(".sbg").forEach(function (g) {
      var sp = g.querySelector("span"); if (!sp || !/^tricopigmentazione/i.test(sp.textContent.trim())) return;
      var ord = ["instagram", "facebook", "youtube", "tiktok"], as = [].slice.call(g.querySelectorAll("a[href]"));
      as.sort(function (a, b) { function k(x) { for (var i = 0; i < ord.length; i++) if (x.href.indexOf(ord[i]) > -1) return i; return 9; } return k(a) - k(b); })
        .forEach(function (a) { g.appendChild(a); });
    });
  }
  /* ---------- freccia "torna su" ---------- */
  (function () {
    var b, vis = false;
    function mk() {
      if (b || !document.body) return;
      var st = document.createElement("style");
      st.textContent = ".su-btn{position:fixed;left:12px;bottom:18px;z-index:9998;height:36px;padding:0 .85rem 0 .7rem;border-radius:999px;background:#fff;border:1.5px solid #B8924F;color:#1B1C1E;display:flex;align-items:center;gap:.4rem;font:600 .78rem/1 Montserrat,system-ui,sans-serif;letter-spacing:.02em;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.35);opacity:0;visibility:hidden;transform:translateY(8px);transition:opacity .25s,transform .25s,visibility .25s;-webkit-tap-highlight-color:transparent}.su-btn.on{opacity:1;visibility:visible;transform:none}.su-btn:hover,.su-btn:focus-visible{background:#FAF6EC}.su-btn svg{width:15px;height:15px;color:#B8924F;flex:none}@media(min-width:901px){.su-btn{left:22px;bottom:24px}}";
      document.head.appendChild(st);
      b = document.createElement("button"); b.type = "button"; b.className = "su-btn"; b.setAttribute("aria-label", "Torna in alto"); b.title = "Torna in alto";
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>Torna su';
      b.addEventListener("click", function () {
        var rm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: rm ? "auto" : "smooth" });
      });
      document.body.appendChild(b);
    }
    function check() { var on = (window.pageYOffset || document.documentElement.scrollTop) > 500; if (on !== vis) { vis = on; mk(); if (b) b.classList.toggle("on", on); } }
    var tick = false;
    window.addEventListener("scroll", function () { if (tick) return; tick = true; requestAnimationFrame(function () { tick = false; check(); }); }, { passive: true });
    document.addEventListener("DOMContentLoaded", check);
  })();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", monta); else monta();
})();
