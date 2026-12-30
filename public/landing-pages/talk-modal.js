/* ============================================================
   "LET'S TALK!" LEAD-CAPTURE FORM — shared component
   ------------------------------------------------------------
   The same form is used in two places:
   1. An overlay injected once per page. Every element carrying
      data-talk-trigger (nav "Let's Talk!" pill, hero CTA, kiosk
      page CTAs, ...) opens it instead of navigating to
      contact.html. The anchors keep their normal
      href="/contact" as a no-JS fallback.
   2. Inline on the page, wherever an element carries
      data-talk-inline (e.g. the home page, after "What's Included?").

   HUBSPOT SETUP: replace TALK_HUBSPOT_PORTAL_ID / TALK_HUBSPOT_FORM_GUID
   below with your real portal ID + form GUID (HubSpot > your form >
   Share > Embed code). Field names on the left of fieldMap below
   must match your HubSpot form's internal field names.
   ============================================================ */
(function(){
  var TALK_HUBSPOT_PORTAL_ID = "14495142";
  var TALK_HUBSPOT_FORM_GUID = "8eea1b28-f409-476f-95c0-48d769f516ae";   /* https://8moiu.share.hsforms.com/2juobKPQJR2-VwEjXafUWrg */
  /* the HubSpot form's consent box, optional here ("other communications" subscription) */
  var TALK_HUBSPOT_SUBSCRIPTION_ID = 11922088;

  // `id` keeps the checkbox/label pairs unique when the form appears twice on a page.
  function formMarkup(id){
    return ''
    + '      <form class="tm-form">'
    + '        <div class="tm-row">'
    + '          <div class="tm-group"><label>First Name*</label><input type="text" name="firstname" autocomplete="given-name" required></div>'
    + '          <div class="tm-group"><label>Last Name*</label><input type="text" name="lastname" autocomplete="family-name" required></div>'
    + '        </div>'
    + '        <div class="tm-row">'
    + '          <div class="tm-group"><label>Phone*</label><input type="tel" name="phone" autocomplete="tel" required></div>'
    + '          <div class="tm-group"><label>Email*</label><input type="email" name="email" autocomplete="email" required></div>'
    + '        </div>'
    + '        <div class="tm-row">'
    + '          <div class="tm-group">'
    + '            <label>Country*</label>'
    + '            <select name="country" required>'
    + '              <option value=""></option>'
    + '              <option>Canada</option>'
    + '              <option>United States</option>'
    + '              <option>Mexico/Costa Rica</option>'
    + '              <option>Outside of North America</option>'
    + '            </select>'
    + '          </div>'
    + '          <div class="tm-group"><label>State/Province*</label><input type="text" name="province" autocomplete="address-level1" required></div>'
    + '        </div>'
    + '        <div class="tm-extra">'
    + '          <div class="tm-row">'
    + '            <div class="tm-group"><label>Company Name</label><input type="text" name="company"></div>'
    + '            <div class="tm-group"><label>Employment Role</label><input type="text" name="role" autocomplete="organization-title"></div>'
    + '          </div>'
    + '          <div class="tm-row">'
    + '            <div class="tm-group"><label>Address</label><input type="text" name="address"></div>'
    + '            <div class="tm-group"><label>City</label><input type="text" name="city"></div>'
    + '          </div>'
    + '          <div class="tm-row">'
    + '            <div class="tm-group"><label>Postal/Zip Code</label><input type="text" name="postal"></div>'
    + '          </div>'
    + '          <div class="tm-row single">'
    + '            <div class="tm-group"><label>What Region/Market/Country Are You Interested In Developing? <span class="hint">Please be as specific as possible</span></label><input type="text" name="region_interest"></div>'
    + '          </div>'
    + '          <div class="tm-row">'
    + '            <div class="tm-group"><label>Units Interested</label>'
    + '              <input type="number" name="num_units" min="1" step="1" inputmode="numeric">'
    + '            </div>'
    + '            <div class="tm-group"><label>Unencumbered Cash Available</label>'
    + '              <select name="investment"><option value=""></option><option>$1,000,000+</option><option>$500,000 - $1,000,000</option><option>$100,000 - $500,000</option><option>&lt; $100,000</option></select>'
    + '            </div>'
    + '          </div>'
    + '          <div class="tm-row single">'
    + '            <div class="tm-group"><label>How Did You First Hear About PFX?</label>'
    + '              <select name="referral"><option value=""></option><option>Facebook</option><option>Instagram</option><option>Google</option><option>Web Search</option><option>News Article</option><option>Word of Mouth</option><option>Other</option></select>'
    + '            </div>'
    + '          </div>'
    + '          <div class="tm-row single">'
    + '            <div class="tm-group"><label>Additional Information (Optional) <span class="hint">Let us know if there is any additional information you\'d like to share!</span></label><textarea name="additional_info"></textarea></div>'
    + '          </div>'
    + '        </div>'
    + '        <p class="kiosk-note" data-kiosk-note hidden></p>'
    + '        <p class="tm-consent">PizzaForno is committed to protecting and respecting your privacy. You may unsubscribe from these communications at any time. By submitting, you allow PizzaForno to store and process the information above to respond to you.</p>'
    + '        <div class="tm-checkbox-row"><input type="checkbox" id="' + id + 'Consent" name="consent_comms" value="1"><label for="' + id + 'Consent">I agree to receive marketing and promotional text messages from Powered by PFX. (optional)</label></div>'
    + '        <div class="tm-actions">'
    + '          <button type="submit" class="tm-submit">Submit Inquiry</button>'
    + '          <button type="button" class="tm-add-more">Add More Information +</button>'
    + '        </div>'
    + '      </form>';
  }

  var HEAD = ''
    + '      <div class="tm-head">'
    + '        <h2>Ready to Explore Automation?</h2>'
    + '        <p>Contact us for detailed specifications, site requirements, and pricing. The more details you provide, the better we can assist you.</p>'
    + '      </div>';
  var BADGE = '      <span class="tm-badge">1 min</span>';
  var SHOW_LESS = '    <button type="button" class="tm-show-less">Show Less</button>';

  var OVERLAY_MARKUP = ''
    + '<div class="tm-overlay" id="talkOverlay" aria-hidden="true">'
    + '  <div class="tm-wrap">'
    + '    <div class="tm-card">'
    + '      <button type="button" class="tm-close" id="talkClose" aria-label="Close">X</button>'
    + HEAD + BADGE + formMarkup('talk')
    + SHOW_LESS
    + '    </div>'
    + '  </div>'
    + '</div>';

  var INLINE_MARKUP = ''
    + '  <div class="tm-wrap">'
    + '    <div class="tm-card">'
    + HEAD + BADGE + formMarkup('talkInline')
    + '    </div>'
    + '  </div>';

  // Wires up the two-stage expand/collapse and HubSpot submit for one form instance.
  // opts.onSuccess runs after a successful submit (e.g. to close the overlay).
  // opts.onAddMore replaces the in-place expand (the inline form opens the overlay instead).
  // opts.onShowLess runs instead of collapsing, when set and returning true.
  function wireForm(root, opts){
    opts = opts || {};
    var badge     = root.querySelector('.tm-badge');
    var extra     = root.querySelector('.tm-extra');
    var actions   = root.querySelector('.tm-actions');
    var addMore   = root.querySelector('.tm-add-more');
    var showLess  = root.querySelector('.tm-show-less');
    var form      = root.querySelector('.tm-form');
    var submitBtn = root.querySelector('.tm-submit');

    function expand(){
      extra.classList.add('open');
      actions.classList.add('tm-expanded');
      if(showLess) showLess.classList.add('open');
      badge.textContent = '3 mins';
    }
    function collapse(){
      extra.classList.remove('open');
      actions.classList.remove('tm-expanded');
      if(showLess) showLess.classList.remove('open');
      badge.textContent = '1 min';
    }

    addMore.addEventListener('click', opts.onAddMore || expand);
    if(showLess) showLess.addEventListener('click', function(){
      if(!(opts.onShowLess && opts.onShowLess())) collapse();
    });

    form.addEventListener('submit', function(event){
      event.preventDefault();
      var data = new FormData(form);

      // Map this site's field names -> HubSpot internal field names (the form's own, read off it).
      var fieldMap = {
        firstname: "firstname",
        lastname: "lastname",
        phone: "phone",
        email: "email",
        country: "country",
        company: "company",
        role: "job_function",
        address: "address",
        city: "city",
        province: "state",
        postal: "postal___zip_code",
        region_interest: "what_region_market_country_are_you_interested_in_developing_",
        num_units: "units_interested",
        investment: "how_much_unencumbered_cash_do_you_have_for_investment_",
        referral: "how_did_you_hear_about_pizzaforno_",
        additional_info: "additional_comments__optional__"
      };

      var fields = [];
      Object.keys(fieldMap).forEach(function(localName){
        var val = data.get(localName);
        if(localName === 'additional_info' && window.PFXKiosk) val = window.PFXKiosk.add(val);   /* which kiosk they were looking at */
        if(val !== null && val !== ""){
          fields.push({ name: fieldMap[localName], value: val });
        }
      });

      var payload = {
        fields: fields,
        context: { hutk: (document.cookie.match(/(?:^|; )hubspotutk=([^;]+)/) || [])[1], pageUri: window.location.href, pageName: document.title },   /* hutk: ties the lead to their visits */
        legalConsentOptions: { consent: {
          consentToProcess: true,
          text: "PizzaForno is committed to protecting and respecting your privacy. You may unsubscribe from these communications at any time. By submitting, you allow PizzaForno to store and process the information above to respond to you.",
          communications: data.get('consent_comms') ? [{ value: true, subscriptionTypeId: TALK_HUBSPOT_SUBSCRIPTION_ID, text: "I agree to receive marketing and promotional text messages from Powered by PFX." }] : []
        } }
      };
      var endpoint = "https://api.hsforms.com/submissions/v3/integration/submit/"
        + TALK_HUBSPOT_PORTAL_ID + "/" + TALK_HUBSPOT_FORM_GUID;

      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting...';

      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
      .then(function(res){
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit Inquiry';
        if(res.ok){
          form.reset();
          collapse();
          if(opts.onSuccess) opts.onSuccess();
          /* every successful inquiry lands on the thank-you page */
          window.location.href = '/thank-you';
        } else {
          alert("Something went wrong submitting the form. Please try again.");
        }
      })
      .catch(function(){
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit Inquiry';
        alert("Something went wrong submitting the form. Please try again.");
      });
    });

    return { form: form, expand: expand, collapse: collapse };
  }

  // Copies every same-named field value from one form to another.
  function copyValues(from, to){
    Array.prototype.forEach.call(from.elements, function(el){
      if(!el.name || !to.elements[el.name]) return;
      var target = to.elements[el.name];
      if(el.type === 'checkbox') target.checked = el.checked;
      else target.value = el.value;
    });
  }

  function init(){
    document.body.insertAdjacentHTML('beforeend', OVERLAY_MARKUP);

    var overlay  = document.getElementById('talkOverlay');
    var closeBtn = document.getElementById('talkClose');

    // The inline form that opened the overlay via "Add More Information", if any.
    var openedFrom = null;

    // Opened from the kiosk customizer: its own heading, and the design goes in with the inquiry.
    var heading = overlay.querySelector('.tm-head h2'), usual = heading.textContent;
    var designNote = document.createElement('p');
    designNote.className = 'tm-design'; designNote.hidden = true;
    overlay.querySelector('.tm-head').appendChild(designNote);
    var written = '';
    function setDesign(title, design){
      var box = modal.form.elements.additional_info;
      heading.textContent = title || usual;
      designNote.hidden = !design;
      designNote.textContent = design ? 'Your design: ' + design + '.' : '';
      if(written && box.value.indexOf(written) === 0) box.value = box.value.slice(written.length).replace(/^\n/, '');
      written = design ? 'Kiosk design from the website: ' + design + '.' : '';
      if(written) box.value = written + (box.value ? '\n' + box.value : '');
    }
    window.PFXTalk = { open: function(o){ openedFrom = null; setDesign(o && o.title, o && o.design); show(); } };

    function openModal(e){
      if(e) e.preventDefault();
      openedFrom = null;
      setDesign();
      // asked from the Indoor or ATM section of the home page
      var from = e && e.currentTarget.closest && e.currentTarget.closest('#pathways, #lessons');
      if(from && window.PFXKiosk) window.PFXKiosk.seen(from.id === 'pathways' ? 'indoor' : 'atm');
      show();
    }
    function show(){
      overlay.classList.add('open');
      overlay.setAttribute('aria-hidden', 'false');
      document.body.classList.add('tm-locked');
    }
    function closeModal(){
      // Carry anything typed in the overlay back to the inline form it came from.
      if(openedFrom){ copyValues(modal.form, openedFrom.form); modal.collapse(); openedFrom = null; }
      overlay.classList.remove('open');
      overlay.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('tm-locked');
    }

    document.querySelectorAll('[data-talk-trigger]').forEach(function(el){
      el.addEventListener('click', openModal);
    });

    closeBtn.addEventListener('click', closeModal);
    overlay.addEventListener('click', function(e){
      if(e.target === overlay) closeModal();
    });
    document.addEventListener('keydown', function(e){
      if(e.key === 'Escape' && overlay.classList.contains('open')) closeModal();
    });
    var modal = wireForm(overlay, {
      onSuccess: function(){
        if(openedFrom){ openedFrom.form.reset(); openedFrom = null; }
        closeModal();
      },
      // Opened from an inline form: "Show Less" returns to that form.
      onShowLess: function(){
        if(!openedFrom) return false;
        closeModal();
        return true;
      }
    });

    document.querySelectorAll('[data-talk-inline]').forEach(function(el){
      el.classList.add('tm-inline');
      el.innerHTML = INLINE_MARKUP;
      var inline = wireForm(el, {
        // Open the full overlay, already expanded, with what's been typed so far.
        onAddMore: function(){
          modal.form.reset();
          setDesign();
          copyValues(inline.form, modal.form);
          modal.expand();
          openedFrom = inline;
          show();
        }
      });
    });
  }

  var start = init;
  init = function(){ start(); if(window.PFXKiosk) window.PFXKiosk.refresh(); };
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
