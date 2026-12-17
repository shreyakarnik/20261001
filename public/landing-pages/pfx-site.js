/* =====================================================================
   PFX site-wide extras (styles in pfx-site.css)
   1. Cookie banner. Asks once; the answer is kept in localStorage under
      "pfx_consent". Accepting loads analytics.js's tools on the spot.
   2. Newsletter sign-up, added above every footer and wherever a page has
      an element with data-pfx-news (the blog post sidebar). Sign-ups go to
      the HubSpot newsletter form below; the fields here match that form's
      fields, so update both together.
   ===================================================================== */
(function () {
  var CONSENT_KEY = 'pfx_consent';

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function make(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }

  /* ---------------------------------------------------- cookie banner */
  function cookieBanner() {
    if (get(CONSENT_KEY)) return;
    var b = make(
      '<div class="pfx-cookie" role="region" aria-label="Cookie consent">' +
        '<p>We use cookies to understand how visitors use this site and to improve it. ' +
        'See our <a href="/privacy-policy">Privacy Policy</a>.</p>' +
        '<div class="pfx-cookie-btns">' +
          '<button type="button" class="pfx-cookie-no">Decline</button>' +
          '<button type="button" class="pfx-cookie-yes">Accept</button>' +
        '</div>' +
      '</div>');
    document.body.appendChild(b);
    requestAnimationFrame(function () { requestAnimationFrame(function () { b.classList.add('on'); }); });
    function close(choice) {
      set(CONSENT_KEY, choice);
      b.classList.remove('on');
      setTimeout(function () { b.remove(); }, 450);
      if (choice === 'accepted' && typeof window.pfxLoadAnalytics === 'function') window.pfxLoadAnalytics();
    }
    b.querySelector('.pfx-cookie-yes').addEventListener('click', function () { close('accepted'); });
    b.querySelector('.pfx-cookie-no').addEventListener('click', function () { close('declined'); });
  }

  /* ---------------------------------------------------- newsletter */
  // HubSpot form: https://8moiu.share.hsforms.com/20uGQX-BZROKMKdbw73uPmw
  var NEWS_PORTAL = '14495142';
  var NEWS_FORM = 'd2e1905f-e059-44e2-8c29-d6f0ef7b8f9b';
  var NEWS_SUBSCRIPTION = 11922088;   // the form's required "other communications" box
  var NEWS_CONSENT = 'I agree to receive marketing and promotional text messages from Powered by PFX.';
  var NEWS_PROCESS = 'By clicking submit below, you consent to allow Pizza Forno to store and process the personal information submitted above to provide you the content requested.';
  var newsCount = 0;

  function newsletter(variant) {
    var id = 'pfxn' + (++newsCount);
    function field(name, type, label, auto, extra) {
      return '<div class="pfx-news-field' + (extra || '') + '"><label for="' + id + name + '">' + label + '</label>' +
        '<input id="' + id + name + '" name="' + name + '" type="' + type + '" autocomplete="' + auto + '" maxlength="120"></div>';
    }
    var box = make(
      '<div class="pfx-news pfx-news--' + variant + '">' +
        '<div class="pfx-news-intro"><p class="pfx-news-title">Subscribe to our monthly newsletter</p>' +
        '<p>PFX news, kiosk launches, operator stories and ROI insights, once a month in your inbox.</p></div>' +
        '<form class="pfx-news-form" novalidate>' +
          '<div class="pfx-news-fields">' +
            field('firstname', 'text', 'First Name*', 'given-name') + field('lastname', 'text', 'Last Name*', 'family-name') +
            field('phone', 'tel', 'Phone*', 'tel') + field('email', 'email', 'Email*', 'email') +
            field('state', 'text', 'State/Region', 'address-level1', ' pfx-news-wide') +
          '</div>' +
          '<input class="pfx-news-hp" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">' +
          '<label class="pfx-news-check"><input type="checkbox" name="consent"><span>' + NEWS_CONSENT + '*</span></label>' +
          '<p class="pfx-news-legal">You may unsubscribe at any time. See our <a href="/privacy-policy">Privacy Policy</a>. ' +
            'By subscribing, you allow Pizza Forno to store and process the information above to send you the newsletter.</p>' +
          '<button type="submit" class="pfx-news-btn">Subscribe</button>' +
          '<p class="pfx-news-msg" role="status" aria-live="polite"></p>' +
        '</form>' +
      '</div>');
    var form = box.querySelector('form'), f = form.elements, msg = box.querySelector('.pfx-news-msg'), btn = box.querySelector('.pfx-news-btn');
    function say(text, el) { msg.textContent = text; if (el) el.focus(); }
    function done() {
      form.innerHTML = '<p class="pfx-news-thanks" role="status"><b>Thanks, you\'re on the list.</b> Look out for our next issue.</p>';
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = function (n) { return f[n].value.trim(); };
      say('');
      if (!v('firstname')) return say('Please enter your first name.', f.firstname);
      if (!v('lastname')) return say('Please enter your last name.', f.lastname);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('email'))) return say('Please enter a valid email address.', f.email);
      if (v('phone').replace(/\D/g, '').length < 7) return say('Please enter your phone number.', f.phone);
      if (!f.consent.checked) return say('Please tick the box to agree to receive our text messages.', f.consent);
      if (f.website.value) return done();   // filled in by a bot, not a person
      var fields = ['firstname', 'lastname', 'email', 'phone', 'state'].filter(v).map(function (n) {
        return { objectTypeId: '0-1', name: n, value: v(n) };
      });
      btn.disabled = true; btn.textContent = 'Subscribing…';
      fetch('https://api.hsforms.com/submissions/v3/integration/submit/' + NEWS_PORTAL + '/' + NEWS_FORM, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: fields,
          context: { hutk: (document.cookie.match(/(?:^|; )hubspotutk=([^;]+)/) || [])[1], pageUri: location.href, pageName: document.title },
          legalConsentOptions: { consent: { consentToProcess: true, text: NEWS_PROCESS,
            communications: [{ value: f.consent.checked, subscriptionTypeId: NEWS_SUBSCRIPTION, text: NEWS_CONSENT }] } }
        })
      }).then(function (r) {
        if (r.ok) return done();
        return r.json().catch(function () { return {}; }).then(function (body) {
          var types = (body.errors || []).map(function (x) { return x.errorType; }).join(' ');
          throw new Error(/EMAIL/.test(types) ? 'Please check your email address.' : /NUMBER|PHONE/.test(types) ? 'Please check your phone number.' : '');
        });
      }).catch(function (err) {
        say(err.message || 'Something went wrong. Please try again.');
        btn.disabled = false; btn.textContent = 'Subscribe';
      });
    });
    return box;
  }
  function mountNewsletters() {
    // a page can leave it out with <body data-no-newsletter> (the FAQ page, which has its own form)
    var inner = document.body.hasAttribute('data-no-newsletter') ? null : document.querySelector('footer .footer-inner, .pfx-footer .footer-inner');
    if (inner && !inner.parentNode.querySelector('.pfx-news--footer')) inner.parentNode.insertBefore(newsletter('footer'), inner);
    document.querySelectorAll('[data-pfx-news]').forEach(function (el) {
      if (!el.querySelector('.pfx-news')) el.appendChild(newsletter('card'));
    });
  }
  window.pfxNewsletter = mountNewsletters;

  function init() { cookieBanner(); mountNewsletters(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* Kiosk feature showcase ([data-kshow]): click a tab to show its images; the
   active tab's rule fills as a timer and moves on to the next when it runs out
   (paused while hovered, off with reduced motion). */
(function () {
  function wire(root) {
    var tabs = [].slice.call(root.querySelectorAll('.kshow-tab'));
    var sets = [].slice.call(root.querySelectorAll('.kshow-set'));
    var desc = root.querySelector('.kshow-desc-m');
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function show(i) {
      tabs.forEach(function (t, k) {
        t.classList.toggle('on', k === i); t.setAttribute('aria-selected', k === i ? 'true' : 'false');
        var bar = t.querySelector('.kshow-rule i'); if (bar) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; }
      });
      sets.forEach(function (s, k) { s.classList.toggle('on', k === i); });
      if (desc) desc.textContent = tabs[i].querySelector('p').textContent;
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { show(i); });
      var bar = t.querySelector('.kshow-rule i');
      if (bar && !reduce) bar.addEventListener('animationend', function () {
        if (t.classList.contains('on')) show((i + 1) % tabs.length);
      });
    });
    root.addEventListener('mouseenter', function () { root.classList.add('paused'); });
    root.addEventListener('mouseleave', function () { root.classList.remove('paused'); });
    show(0);
  }
  function init() { [].forEach.call(document.querySelectorAll('[data-kshow]'), wire); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
