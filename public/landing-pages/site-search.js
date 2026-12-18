/* =========================================================
   PFX SITE SEARCH
   -------------------------------------------------------
   Powers the search button in the shared nav on every page.
   Finds the kiosk pages, the FAQs and the blog posts. Posts
   come from PFX_BLOG_POSTS (blog-data.js, must be loaded
   BEFORE this file); kiosks and FAQs are read from their
   pages the first time the search opens.

   Include on every page as:
     <script src="blog-data.js"></script>
     <script src="site-search.js"></script>
   and add this button inside the shared nav markup:
     <button type="button" class="search-btn" id="siteSearchBtn" aria-label="Search blog">…</button>
   ========================================================= */
(function () {
  const posts = (typeof PFX_BLOG_POSTS !== "undefined") ? PFX_BLOG_POSTS : [];

  const style = document.createElement("style");
  style.textContent = `
    .search-btn{
      display:flex; align-items:center; justify-content:center;
      width:42px; height:42px; flex-shrink:0;
      background:none; border:none;
      color:#000; cursor:pointer; padding:0;
    }
    .search-btn:hover{ color:#C00022; }
    .search-overlay{
      position:fixed; inset:0; background:rgba(0,0,0,0.5);
      display:none; align-items:flex-start; justify-content:center;
      padding:10vh 20px 20px; z-index:1000;
    }
    .search-overlay.open{ display:flex; }
    .search-panel{
      background:#fff; width:100%; max-width:640px; border-radius:12px;
      box-shadow:0 10px 40px rgba(0,0,0,0.25); overflow:hidden;
      font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;
      max-height:70vh; display:flex; flex-direction:column;
    }
    .search-input-row{
      display:flex; align-items:center; gap:10px;
      border-bottom:1px solid #E8EAED; padding:14px 18px;
    }
    .search-input-row svg{ flex-shrink:0; color:#888686; }
    .search-input-row input{
      border:none; outline:none; font-size:16px; flex:1;
      font-family:inherit; color:#000;
    }
    .search-close{
      border:none; background:none; cursor:pointer; color:#888686;
      font-size:13px; font-weight:400; letter-spacing:.05em; text-transform:uppercase;
      padding:6px 10px; border-radius:12px;
    }
    .search-close:hover{ background:#EFF3F5; color:#000; }
    .search-results{ overflow-y:auto; padding:8px; }
    .search-result{
      display:block; padding:12px 14px; border-radius:12px;
      text-decoration:none; color:inherit; margin-bottom:4px;
    }
    .search-result:hover{ background:#EFF3F5; }
    .search-result h4{ font-size:15px; font-weight:700; margin-bottom:4px; color:#000; }
    .search-result p{ font-size:13.5px; color:#888686; margin-bottom:6px; line-height:1.5; }
    .search-result .tags{ display:flex; gap:6px; flex-wrap:wrap; }
    .search-result .tag{
      font-size:10.5px; font-weight:700; letter-spacing:.05em; text-transform:uppercase;
      background:#EFF3F5; color:#C00022; padding:3px 8px; border-radius:12px;
    }
    .search-empty{ padding:32px 18px; text-align:center; color:#888686; font-size:14px; }
    .search-hint{ padding:10px 18px 16px; font-size:12px; color:#888686; }
  `;
  document.head.appendChild(style);

  const overlay = document.createElement("div");
  overlay.className = "search-overlay";
  overlay.innerHTML = `
    <div class="search-panel" role="dialog" aria-modal="true" aria-label="Search the site">
      <div class="search-input-row">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
        <input type="text" id="siteSearchInput" placeholder="Search kiosks, FAQs and blog posts…" autocomplete="off">
        <button type="button" class="search-close" id="siteSearchClose">Esc</button>
      </div>
      <div class="search-results" id="siteSearchResults"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  const input = overlay.querySelector("#siteSearchInput");
  const results = overlay.querySelector("#siteSearchResults");

  /* The kiosk pages and the FAQ are read from the pages themselves the first time the
     search opens, so whatever is edited there is what the search finds. */
  const KIOSKS = ["kiosk-outdoor", "kiosk-indoor", "kiosk-atm"];
  let kiosks = [], faqs = [], asked = null, failed = false;
  const clean = function (el) { return el ? el.textContent.replace(/\s+/g, " ").trim() : ""; };
  const slug = function (t) { return t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); };
  function page(name) {
    return fetch("/" + name + ".html").then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.text();
    }).then(function (t) { return new DOMParser().parseFromString(t, "text/html"); });
  }
  function readKiosk(doc, name) {
    const lines = [];
    doc.querySelectorAll(".pp-lede, .pp-price, .pp-campus > div, .pp-why li, .pp-steps li, .pp-places li, .pp-quote, .kp-stat, .kp-list li, .kp-certs li").forEach(function (el) {
      const parts = Array.prototype.map.call(el.children, clean).filter(Boolean);
      lines.push(el.matches(".pp-lede, .pp-price") || !parts.length ? clean(el) : parts.join(": "));
    });
    return { title: clean(doc.querySelector(".pp-eyebrow")) || name, lead: clean(doc.querySelector(".pp-lede")), lines: lines, href: "/" + name, tags: ["Kiosk"] };
  }
  function load() {
    if (asked) return;
    failed = false;
    asked = Promise.all(KIOSKS.map(function (name) {
      return page(name).then(function (d) { return readKiosk(d, name); });
    }).concat(page("faq").then(function (d) {
      return Array.prototype.map.call(d.querySelectorAll(".faq-list .faq-item"), function (it) {
        const q = clean(it.querySelector(".faq-q")), a = Array.prototype.map.call(it.querySelectorAll(".faq-a p, .faq-a li"), clean).join(" ") || clean(it.querySelector(".faq-a"));
        return { title: q, lead: a, lines: [a], href: "/faq#" + slug(q), tags: ["FAQ"] };
      });
    })).map(function (p) { return p.catch(function () { failed = true; return null; }); })).then(function (got) {
      faqs = got.pop() || [];
      kiosks = got.filter(Boolean);
      kiosks.push({ title: "Compare All Kiosks", lead: "The Outdoor, Indoor and ATM kiosks side by side: price, size, weight, power and capacity.", lines: [], href: "/kiosk-outdoor#compare", tags: ["Kiosk"] });
      if (failed) asked = null;      /* try again the next time it opens */
      if (overlay.classList.contains("open")) renderResults(input.value);
    });
  }
  /* long answers are cut to the part that matches */
  function cut(t, words) {
    if (t.length <= 170) return t;
    const at = words.length ? Math.max(0, t.toLowerCase().indexOf(words[0])) : 0;
    let from = at > 110 ? t.indexOf(" ", at - 60) + 1 : 0;
    const part = t.slice(from, from + 165);
    return (from ? "\u2026" : "") + (from + 165 < t.length ? part.replace(/\s+\S*$/, "") + "\u2026" : part);
  }

  function renderResults(query) {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    /* words match from their start: "clean" finds "cleaning", but "ul" doesn't find "schedule" */
    const tests = words.map(function (w) { return new RegExp("(^|[^a-z0-9])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); });
    const has = function (t) { return tests.every(function (r) { return r.test(t); }); };
    const blog = posts.map(function (p) {
      return { title: p.title, lead: p.excerpt || "", lines: [], href: "/posts/" + encodeURIComponent(p.slug), tags: p.tags };
    });
    let list = kiosks.concat(words.length ? faqs : [], blog);      /* before anything is typed: the kiosks, then the posts */
    if (words.length) {
      list = list.filter(function (x) { return has([x.title, x.lead, x.tags.join(" ")].concat(x.lines).join(" ")); });
      list = list.filter(function (x) { return has(x.title); }).concat(list.filter(function (x) { return !has(x.title); }));   /* matching titles first */
    }
    if (!list.length) {
      results.innerHTML = '<div class="search-empty">Nothing matches \u201c' + escapeHtml(query) + '\u201d. Try a different word.</div>';
      return;
    }
    results.innerHTML = list.map(function (x) {
      const line = words.length && !has(x.lead) && x.lines.find(has) || x.lead;
      return '<a class="search-result" href="' + escapeHtml(x.href) + '">' +
        '<h4>' + escapeHtml(x.title) + '</h4>' +
        (line ? '<p>' + escapeHtml(cut(line, words)) + '</p>' : '') +
        '<div class="tags">' + x.tags.map(function (t) { return '<span class="tag">' + escapeHtml(t) + '</span>'; }).join('') + '</div>' +
        '</a>';
    }).join('');
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function openSearch() {
    overlay.classList.add("open");
    input.value = "";
    renderResults("");
    load();
    setTimeout(function () { input.focus(); }, 10);
  }

  function closeSearch() {
    overlay.classList.remove("open");
  }

  input.addEventListener("input", function () { renderResults(input.value); });
  overlay.querySelector("#siteSearchClose").addEventListener("click", closeSearch);
  overlay.addEventListener("click", function (e) { if (e.target === overlay || e.target.closest(".search-result")) closeSearch(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && overlay.classList.contains("open")) closeSearch();
    if (e.key === "/" && !overlay.classList.contains("open")) {
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        e.preventDefault();
        openSearch();
      }
    }
  });

  document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll(".search-btn, #siteSearchBtn").forEach(function (btn) {
      btn.addEventListener("click", openSearch);
    });
  });

  window.PFXSearch = { open: openSearch, close: closeSearch };
})();
