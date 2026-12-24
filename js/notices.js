/* ═══════════════════════════════════════════════════════
   notices.js — Dibya Jyoti Dhar · Site Notices & Seasonal UI
   1. Temporary Phone Number (MNP) Notice Popup (24h dismissal)
   2. Seasonal Christmas Greeting Popup + Subtle Snowfall
      (Active Dec 24–26, 2026 in visitor's local time)
   3. Coordinated sequential display (never overlaps, non-blocking)
═══════════════════════════════════════════════════════ */

'use strict';

/**
 * Easy-to-update configuration for site notices and seasonal effects.
 * - Set phoneNotice.enabled = false once MNP porting is complete.
 * - Update christmas.startDate / endDate (YYYY-MM-DD) for future years.
 */
const SITE_NOTICES_CONFIG = {
  phoneNotice: {
    enabled: true,
    dismissDurationHours: 24,
    storageKey: 'djd-phone-mnp-notice-dismissed-at',
    // Reuses the existing email address from the portfolio contact section
    email: 'engr.dibya@gmail.com',
    // Optional: set to your existing WhatsApp link (e.g. 'https://wa.me/...') if added to the site
    whatsappUrl: null,
  },
  christmas: {
    enabled: true,
    // Inclusive local calendar dates (YYYY-MM-DD)
    startDate: '2026-12-24',
    endDate: '2026-12-26',
    storageKeyPrefix: 'djd-christmas-greeting-dismissed',
    snowfall: {
      enabled: true,
      desktopFlakeCount: 36,
      mobileFlakeCount: 18,
      lowPerfFlakeCount: 12,
    },
  },
};

(function initSiteNotices() {
  /* ─── Safe localStorage helpers ─── */
  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors (e.g. restricted private browsing)
    }
  }

  /* ─── Local date window check (inclusive YYYY-MM-DD) ─── */
  function parseLocalDate(yyyyMmDd, endOfDay) {
    const parts = String(yyyyMmDd).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    const [year, month, day] = parts;
    return endOfDay
      ? new Date(year, month - 1, day, 23, 59, 59, 999)
      : new Date(year, month - 1, day, 0, 0, 0, 0);
  }

  function isChristmasPeriodActive(now = new Date()) {
    const cfg = SITE_NOTICES_CONFIG.christmas;
    if (!cfg.enabled) return false;
    const start = parseLocalDate(cfg.startDate, false);
    const end = parseLocalDate(cfg.endDate, true);
    if (!start || !end) return false;
    return now >= start && now <= end;
  }

  function getChristmasStorageKey() {
    const cfg = SITE_NOTICES_CONFIG.christmas;
    return `${cfg.storageKeyPrefix}-${cfg.startDate}_${cfg.endDate}`;
  }

  function isPhoneNoticeDismissed(nowMs = Date.now()) {
    const cfg = SITE_NOTICES_CONFIG.phoneNotice;
    const raw = readStorage(cfg.storageKey);
    if (!raw) return false;
    const dismissedAt = Number(raw);
    if (!Number.isFinite(dismissedAt)) return false;
    const ttlMs = cfg.dismissDurationHours * 60 * 60 * 1000;
    return nowMs - dismissedAt < ttlMs;
  }

  function shouldShowPhoneNotice() {
    return SITE_NOTICES_CONFIG.phoneNotice.enabled && !isPhoneNoticeDismissed();
  }

  function shouldShowChristmasPopup() {
    if (!isChristmasPeriodActive()) return false;
    return readStorage(getChristmasStorageKey()) !== '1';
  }

  /* ─── Lightweight Snowfall (Christmas period only) ─── */
  let snowfallEl = null;

  function mountSnowfall() {
    const cfg = SITE_NOTICES_CONFIG.christmas.snowfall;
    if (!cfg.enabled || !isChristmasPeriodActive()) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotionQuery.matches) return;

    if (snowfallEl) return;

    const isMobile = window.innerWidth <= 768;
    const lowCores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4;
    const lowMem = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4;

    let count = cfg.desktopFlakeCount;
    if (lowCores || lowMem) {
      count = Math.min(count, cfg.lowPerfFlakeCount);
    } else if (isMobile) {
      count = Math.min(count, cfg.mobileFlakeCount);
    }

    const container = document.createElement('div');
    container.className = 'christmas-snowfall';
    container.id = 'christmasSnowfall';
    container.setAttribute('aria-hidden', 'true');

    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const flake = document.createElement('span');
      flake.className = 'snowflake';

      const size = (3 + Math.random() * 4.5).toFixed(1);
      const xPos = (Math.random() * 100).toFixed(2);
      const duration = (10 + Math.random() * 10).toFixed(2);
      // Negative delay distributes flakes naturally across the viewport on initial load
      const delay = (-Math.random() * Number(duration)).toFixed(2);
      const drift = ((Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 24)).toFixed(1);
      const opacity = (0.28 + Math.random() * 0.42).toFixed(2);

      flake.style.setProperty('--snow-size', `${size}px`);
      flake.style.setProperty('--snow-x', `${xPos}%`);
      flake.style.setProperty('--snow-duration', `${duration}s`);
      flake.style.setProperty('--snow-delay', `${delay}s`);
      flake.style.setProperty('--snow-drift', `${drift}px`);
      flake.style.setProperty('--snow-opacity', opacity);

      fragment.appendChild(flake);
    }

    container.appendChild(fragment);
    document.body.prepend(container);
    snowfallEl = container;

    // Remove snowfall dynamically if user enables reduced motion
    reducedMotionQuery.addEventListener('change', (e) => {
      if (e.matches && snowfallEl) {
        snowfallEl.remove();
        snowfallEl = null;
      } else if (!e.matches && !snowfallEl && isChristmasPeriodActive()) {
        mountSnowfall();
      }
    });
  }

  /* ─── Shared Non-Blocking Popup Manager ─── */
  let activePopup = null;
  let activeKeyHandler = null;

  function closePopup(popupEl, onClosed) {
    if (!popupEl || popupEl !== activePopup) return;

    const focusWasInside = popupEl.contains(document.activeElement);
    activePopup = null;

    if (activeKeyHandler) {
      document.removeEventListener('keydown', activeKeyHandler);
      activeKeyHandler = null;
    }

    popupEl.classList.remove('is-visible');

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const finish = () => {
      popupEl.remove();
      if (focusWasInside) {
        const mainTarget = document.getElementById('main') || document.body;
        if (mainTarget && typeof mainTarget.focus === 'function') {
          if (!mainTarget.hasAttribute('tabindex')) mainTarget.setAttribute('tabindex', '-1');
          mainTarget.focus({ preventScroll: true });
        }
      }
      if (typeof onClosed === 'function') onClosed();
    };

    if (reducedMotion) {
      finish();
    } else {
      window.setTimeout(finish, 260);
    }
  }

  function showPopupElement(popupEl, onDismiss) {
    if (activePopup) return; // Guarantee popups never overlap
    activePopup = popupEl;
    document.body.appendChild(popupEl);

    const dismiss = () => {
      closePopup(popupEl, onDismiss);
    };

    popupEl.querySelectorAll('[data-notice-close]').forEach((btn) => {
      btn.addEventListener('click', dismiss);
    });

    activeKeyHandler = (e) => {
      if (e.key === 'Escape') {
        dismiss();
      }
    };
    document.addEventListener('keydown', activeKeyHandler);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        popupEl.classList.add('is-visible');
      });
    });
  }

  /* ─── 1. Phone Number MNP Notice Popup ─── */
  function buildPhoneNoticePopup() {
    const cfg = SITE_NOTICES_CONFIG.phoneNotice;
    const isHomePage = Boolean(document.getElementById('contact'));
    const contactHref = isHomePage ? '#contact' : 'index.html#contact';

    const whatsappButtonHtml = cfg.whatsappUrl
      ? `<a href="${cfg.whatsappUrl}" target="_blank" rel="noopener" class="btn btn-primary">
           <i class="fa-brands fa-whatsapp" aria-hidden="true"></i> WhatsApp
         </a>`
      : '';

    const emailButtonHtml = cfg.email
      ? `<a href="mailto:${cfg.email}" class="btn btn-primary">
           <i class="fa-solid fa-envelope" aria-hidden="true"></i> Email Me
         </a>`
      : '';

    const popup = document.createElement('aside');
    popup.id = 'phoneMnpNoticePopup';
    popup.className = 'site-notice-popup site-notice-phone';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-modal', 'false');
    popup.setAttribute('aria-labelledby', 'phoneNoticeTitle');
    popup.setAttribute('aria-describedby', 'phoneNoticeDesc');

    popup.innerHTML = `
      <div class="site-notice-accent-bar" aria-hidden="true"></div>
      <div class="site-notice-inner">
        <div class="site-notice-header">
          <div class="site-notice-title-wrap">
            <div class="site-notice-icon" aria-hidden="true">
              <i class="fa-solid fa-phone-volume"></i>
            </div>
            <div>
              <span class="site-notice-eyebrow">Temporary Notice</span>
              <h2 class="site-notice-title" id="phoneNoticeTitle">A Quick Note About My Phone Number</h2>
            </div>
          </div>
          <button type="button" class="site-notice-close" data-notice-close aria-label="Close phone number notice">
            <i class="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </div>

        <div class="site-notice-body" id="phoneNoticeDesc">
          <p>I recently ported my mobile number from Ryze to Airtel through Mobile Number Portability (MNP), and the transition is still in progress.</p>
          <p>Although some incoming calls are getting through, others may not connect. My mobile operator's customer service has advised that the complete porting process may take up to 7 days.</p>
          <p>If you are unable to reach me by phone during this period, please contact me through WhatsApp or email instead.</p>
          <p>I sincerely apologize for any inconvenience and appreciate your patience and understanding.</p>
        </div>

        <div class="site-notice-actions">
          ${whatsappButtonHtml}
          ${emailButtonHtml}
          <a href="${contactHref}" class="btn btn-outline" data-notice-close>
            <i class="fa-solid fa-paper-plane" aria-hidden="true"></i> Contact Form
          </a>
          <button type="button" class="site-notice-dismiss-link" data-notice-close>
            Got it
          </button>
        </div>
      </div>
    `;

    return popup;
  }

  /* ─── 2. Seasonal Christmas Greeting Popup ─── */
  function buildChristmasPopup() {
    const popup = document.createElement('aside');
    popup.id = 'christmasGreetingPopup';
    popup.className = 'site-notice-popup site-notice-christmas';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-modal', 'false');
    popup.setAttribute('aria-labelledby', 'christmasGreetingTitle');
    popup.setAttribute('aria-describedby', 'christmasGreetingDesc');

    popup.innerHTML = `
      <div class="site-notice-accent-bar" aria-hidden="true"></div>
      <div class="site-notice-inner">
        <div class="site-notice-header" style="margin-bottom:0.65rem">
          <span class="christmas-eyebrow">Season's Greetings</span>
          <button type="button" class="site-notice-close" data-notice-close aria-label="Close Christmas greeting">
            <i class="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </div>

        <div class="christmas-hero-banner">
          <svg class="christmas-tree-art" viewBox="0 0 64 74" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <!-- Star topper -->
            <path d="M32 3L34.4 9.2L41 9.6L35.9 13.8L37.5 20.2L32 16.6L26.5 20.2L28.1 13.8L23 9.6L29.6 9.2L32 3Z" fill="#F59E0B" />
            <!-- Pine layers -->
            <path d="M32 16L17 34H47L32 16Z" fill="#15803D" />
            <path d="M32 26L13 48H51L32 26Z" fill="#166534" />
            <path d="M32 38L9 61H55L32 38Z" fill="#14532D" />
            <!-- Trunk -->
            <rect x="27.5" y="61" width="9" height="10" rx="2" fill="#92400E" />
            <!-- Ornaments -->
            <circle cx="28" cy="30" r="2.3" fill="#FBBF24" />
            <circle cx="37" cy="35" r="2.2" fill="#EF4444" />
            <circle cx="23" cy="44" r="2.4" fill="#EF4444" />
            <circle cx="34" cy="45" r="2.2" fill="#FBBF24" />
            <circle cx="42" cy="53" r="2.5" fill="#FBBF24" />
            <circle cx="21" cy="55" r="2.3" fill="#38BDF8" />
            <circle cx="32" cy="56" r="2.4" fill="#EF4444" />
          </svg>
          <div class="christmas-banner-copy">
            <h2 class="site-notice-title" id="christmasGreetingTitle">Merry Christmas! 🎄</h2>
            <p style="font-size:0.78rem;color:var(--text-secondary);margin:0.2rem 0 0;line-height:1.45">Warm holiday wishes from my desk to yours.</p>
          </div>
          <i class="fa-solid fa-snowflake christmas-sparkle christmas-sparkle-1" aria-hidden="true"></i>
          <i class="fa-solid fa-star christmas-sparkle christmas-sparkle-2" aria-hidden="true"></i>
        </div>

        <div class="site-notice-body" id="christmasGreetingDesc">
          <p>Wishing you and your loved ones a Christmas filled with happiness, peace, warmth, and beautiful moments.</p>
          <p>May the coming year bring new opportunities, success, and prosperity.</p>
          <p>Merry Christmas and Happy Holidays!</p>
          <p class="christmas-signature">— Dibya Jyoti Dhar</p>
        </div>

        <div class="site-notice-actions">
          <button type="button" class="btn btn-christmas" data-notice-close>
            <i class="fa-solid fa-gift" aria-hidden="true"></i> Happy Holidays
          </button>
        </div>
      </div>
    `;

    return popup;
  }

  /* ─── 3. Coordinated Popup Priority Flow ─── */
  function showChristmasIfEligible() {
    if (!shouldShowChristmasPopup()) return;
    const christmasPopup = buildChristmasPopup();
    showPopupElement(christmasPopup, () => {
      writeStorage(getChristmasStorageKey(), '1');
    });
  }

  function runPopupCoordinator() {
    // Snowfall activates independently throughout the Christmas window
    mountSnowfall();

    if (shouldShowPhoneNotice()) {
      const phonePopup = buildPhoneNoticePopup();
      window.setTimeout(() => {
        showPopupElement(phonePopup, () => {
          writeStorage(SITE_NOTICES_CONFIG.phoneNotice.storageKey, String(Date.now()));
          // After closing the phone notice, show Christmas greeting if active & not dismissed
          if (shouldShowChristmasPopup()) {
            window.setTimeout(showChristmasIfEligible, 350);
          }
        });
      }, 450);
    } else if (shouldShowChristmasPopup()) {
      window.setTimeout(showChristmasIfEligible, 450);
    }
  }

  // Expose minimal read-only helper for verification/debugging without polluting globals
  window.__djdNotices = {
    config: SITE_NOTICES_CONFIG,
    isChristmasPeriodActive,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runPopupCoordinator);
  } else {
    runPopupCoordinator();
  }
})();
