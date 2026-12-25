/* ═══════════════════════════════════════════════════════
   notices.js — Dibya Jyoti Dhar · Seasonal & Popup Engine
   Reads centralized settings from window.SITE_NOTICES_CONFIG
   (js/site-config.js).

   Features:
   1. Accurate Asia/Dhaka date + Bangladesh Revised Bengali
      Calendar (Bangla Academy 2019) six-season engine
   2. Six seasonal visual themes (one active at a time):
      Summer, Rainy, Autumn (Durga Puja-inspired Sharot),
      Late Autumn (ripe golden paddy at viewport bottom),
      Winter (snowfall), Spring (petals & green leaves)
   3. Centralized non-blocking popup coordinator (homepage-only):
      Priority 1: Temporary Phone Number (MNP) Emergency Notice
      Priority 2: Annual Celebrations (Jan 1, Feb 21, Mar 26,
                  Apr 14–15, Dec 16, Dec 25)
      Priority 3: Durga Puja Popup (verified Dhaka Panjika)
   4. Dismissal policy:
      - Phone Notice (Emergency): per-page-view only (in-memory;
        shown on every homepage visit/refresh while enabled)
      - All 7 Annual Celebrations: daily Asia/Dhaka dismissal via
        localStorage key celebration_dismissed_<id>_<YYYY-MM-DD>
        (graceful in-memory fallback if storage is unavailable)
═══════════════════════════════════════════════════════ */

'use strict';

(function initSeasonalAndPopupEngine() {
  const CONFIG = window.SITE_NOTICES_CONFIG;
  if (!CONFIG) return;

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
      // Ignore restricted storage environments
    }
  }

  /* ─── Asia/Dhaka Date Helpers ─── */
  function isGregorianLeapYear(year) {
    return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  }

  function formatYmd(year, month, day) {
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  function parseYmd(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
    if (!m) return null;
    return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  }

  /**
   * Returns { year, month (1-12), day (1-31), ymd } in Asia/Dhaka timezone.
   */
  function getDhakaCalendarDate(dateObj = new Date()) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: CONFIG.timezone || 'Asia/Dhaka',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(dateObj);
      const map = {};
      parts.forEach((p) => {
        if (p.type !== 'literal') map[p.type] = Number(p.value);
      });
      if (map.year && map.month && map.day) {
        return {
          year: map.year,
          month: map.month,
          day: map.day,
          ymd: formatYmd(map.year, map.month, map.day),
        };
      }
    } catch {
      // Fallback to UTC+6 offset calculation if Intl timeZone is unavailable
    }
    const utcMs = dateObj.getTime() + dateObj.getTimezoneOffset() * 60000;
    const dhaka = new Date(utcMs + 6 * 3600000);
    const year = dhaka.getFullYear();
    const month = dhaka.getMonth() + 1;
    const day = dhaka.getDate();
    return { year, month, day, ymd: formatYmd(year, month, day) };
  }

  /* ─── Bangladesh Revised Bengali Calendar (Bangla Academy 2019) ─── */
  function toBengaliCalendarDate(dhakaDate) {
    const { year, month, day } = dhakaDate;
    const currentUtc = Date.UTC(year, month - 1, day);
    const pohelaThisYearUtc = Date.UTC(year, 3, 14); // April 14

    let bengaliStartYear = year;
    let startUtc = pohelaThisYearUtc;

    if (currentUtc < pohelaThisYearUtc) {
      bengaliStartYear = year - 1;
      startUtc = Date.UTC(year - 1, 3, 14);
    }

    const bengaliYear = bengaliStartYear - 593;
    const dayOffset = Math.floor((currentUtc - startUtc) / 86400000);

    // Falgun falls in Feb–Mar of (bengaliStartYear + 1)
    const falgunLeap = isGregorianLeapYear(bengaliStartYear + 1);
    const monthLengths = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, falgunLeap ? 30 : 29, 30];

    let remaining = dayOffset;
    let monthIndex = 0;
    while (monthIndex < 11 && remaining >= monthLengths[monthIndex]) {
      remaining -= monthLengths[monthIndex];
      monthIndex++;
    }

    const monthMeta = CONFIG.seasons.bengaliMonths[monthIndex] || CONFIG.seasons.bengaliMonths[0];
    return {
      bengaliYear,
      monthIndex,
      monthBn: monthMeta.bn,
      monthEn: monthMeta.en,
      day: remaining + 1,
      seasonId: monthMeta.season,
    };
  }

  /* ─── Durga Puja & Celebration Matching ─── */
  function isDurgaPujaActiveOn(dhakaDate) {
    const pujaCel = (CONFIG.celebrations || []).find((c) => c.id === 'durga_puja');
    if (pujaCel && pujaCel.enabled === false) return false;
    const entry = CONFIG.durgaPujaDates && CONFIG.durgaPujaDates[dhakaDate.year];
    if (!entry || !entry.start || !entry.end) return false;
    return dhakaDate.ymd >= entry.start && dhakaDate.ymd <= entry.end;
  }

  function isChristmasDecorActiveOn(dhakaDate) {
    const xmas = (CONFIG.celebrations || []).find((c) => c.id === 'christmas');
    return Boolean(xmas && isCelebrationActiveOn(xmas, dhakaDate));
  }

  function isNewYearDecorActiveOn(dhakaDate) {
    const ny = (CONFIG.celebrations || []).find((c) => c.id === 'new_year');
    return Boolean(ny && isCelebrationActiveOn(ny, dhakaDate));
  }

  function isBoishakhDecorActiveOn(dhakaDate) {
    const bsk = (CONFIG.celebrations || []).find((c) => c.id === 'pohela_boishakh');
    return Boolean(bsk && isCelebrationActiveOn(bsk, dhakaDate));
  }

  function isCelebrationActiveOn(cel, dhakaDate) {
    if (!cel || !cel.enabled || !cel.schedule) return false;
    if (cel.schedule.type === 'durga_puja') {
      return isDurgaPujaActiveOn(dhakaDate);
    }
    if (cel.schedule.type === 'fixed') {
      const startYmd = formatYmd(dhakaDate.year, cel.schedule.startMonth, cel.schedule.startDay);
      const endYmd = formatYmd(dhakaDate.year, cel.schedule.endMonth, cel.schedule.endDay);
      return dhakaDate.ymd >= startYmd && dhakaDate.ymd <= endYmd;
    }
    return false;
  }

  /* ─── Page Identity Check (Popups are strictly homepage-only) ─── */
  function isHomePage() {
    if (document.body && document.body.getAttribute('data-page') === 'home') {
      return true;
    }
    // Defensive check if body attribute is absent: verify actual page path & homepage landmarks
    try {
      const path = String((window.location && window.location.pathname) || '').toLowerCase();
      const isRootOrIndex = path === '' || path === '/' || path.endsWith('/index.html') || path === 'index.html';
      if (isRootOrIndex && document.getElementById('home') && document.getElementById('projects')) {
        return true;
      }
    } catch {
      // Ignore location access issues
    }
    return false;
  }

  /* ─── Daily Celebration Dismissal (Asia/Dhaka YYYY-MM-DD) ─── */
  // Fallback memory set used ONLY if localStorage is blocked/unavailable
  const fallbackDismissedKeys = new Set();

  function getCelebrationDailyStorageKey(celId, dhakaYmd) {
    return `celebration_dismissed_${celId}_${dhakaYmd}`;
  }

  function isCelebrationDismissedForDate(celId, dhakaYmd) {
    const key = getCelebrationDailyStorageKey(celId, dhakaYmd);
    if (fallbackDismissedKeys.has(key)) return true;
    return readStorage(key) === '1';
  }

  function markCelebrationDismissedForDate(celId, dhakaYmd) {
    const key = getCelebrationDailyStorageKey(celId, dhakaYmd);
    fallbackDismissedKeys.add(key);
    writeStorage(key, '1');
  }

  /* ─── Emergency MNP Notice Per-Page-View State (No persistent dismissal) ─── */
  let phoneNoticeDismissedThisView = false;

  function getEligibleCelebrations(dhakaDate) {
    if (!isHomePage()) return [];
    const list = (CONFIG.celebrations || []).filter((cel) => {
      if (!isCelebrationActiveOn(cel, dhakaDate)) return false;
      return !isCelebrationDismissedForDate(cel.id, dhakaDate.ymd);
    });
    // Sort by priority (fixed annual celebrations first, then Durga Puja)
    list.sort((a, b) => (a.priority || 1) - (b.priority || 1));
    return list;
  }

  /* ─── Performance-aware Particle Count Helper ─── */
  function resolveParticleCount(desktopCount, mobileCount, lowPerfCount) {
    const isMobile = window.innerWidth <= 768;
    const lowCores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4;
    const lowMem = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4;
    if (lowCores || lowMem) return Math.min(desktopCount, lowPerfCount);
    if (isMobile) return Math.min(desktopCount, mobileCount);
    return desktopCount;
  }

  /* ═══════════════════════════════════════════════════════
     SEASONAL LAYER BUILDERS (Six Seasons of Bangladesh)
  ═══════════════════════════════════════════════════════ */
  let seasonLayerEl = null;

  function teardownSeasonLayer() {
    if (seasonLayerEl) {
      seasonLayerEl.remove();
      seasonLayerEl = null;
    }
    if (window.__djdSnowPlayground && typeof window.__djdSnowPlayground.unmount === 'function') {
      window.__djdSnowPlayground.unmount();
    }
    document.documentElement.removeAttribute('data-season');
    document.documentElement.removeAttribute('data-durga-puja-peak');
    document.documentElement.removeAttribute('data-christmas-decor');
    document.documentElement.removeAttribute('data-new-year-decor');
    document.documentElement.removeAttribute('data-boishakh-decor');
  }

  function buildAlpanaSvg() {
    return `
      <svg viewBox="0 0 180 180" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="90" cy="90" r="80" stroke="#DC2626" stroke-width="1.4" stroke-dasharray="4 5" />
        <circle cx="90" cy="90" r="64" stroke="#F59E0B" stroke-width="1.3" />
        <circle cx="90" cy="90" r="44" stroke="#F8FAFC" stroke-width="1.4" stroke-dasharray="3 4" />
        <circle cx="90" cy="90" r="24" stroke="#DC2626" stroke-width="1.6" />
        <circle cx="90" cy="90" r="8" fill="#F59E0B" fill-opacity="0.7" />
        <g stroke="#F8FAFC" stroke-width="1.3" fill="rgba(220,38,38,0.22)">
          <path d="M90 14C96 30 96 42 90 54C84 42 84 30 90 14Z" />
          <path d="M90 166C96 150 96 138 90 126C84 138 84 150 90 166Z" />
          <path d="M14 90C30 84 42 84 54 90C42 96 30 96 14 90Z" />
          <path d="M166 90C150 84 138 84 126 90C138 96 150 96 166 90Z" />
          <path d="M36 36C51 43 60 52 64 64C52 60 43 51 36 36Z" />
          <path d="M144 36C129 43 120 52 116 64C128 60 137 51 144 36Z" />
          <path d="M36 144C51 137 60 128 64 116C52 120 43 129 36 144Z" />
          <path d="M144 144C129 137 120 128 116 116C128 120 137 129 144 144Z" />
        </g>
        <g fill="#F59E0B">
          <circle cx="90" cy="6" r="2.5" /><circle cx="90" cy="174" r="2.5" />
          <circle cx="6" cy="90" r="2.5" /><circle cx="174" cy="90" r="2.5" />
          <circle cx="30" cy="30" r="2" /><circle cx="150" cy="30" r="2" />
          <circle cx="30" cy="150" r="2" /><circle cx="150" cy="150" r="2" />
        </g>
      </svg>
    `;
  }

  function buildKashClusterSvg() {
    return `
      <svg viewBox="0 0 240 165" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Stalk 1 -->
        <g class="kash-stalk" style="--kash-speed:5.4s;--kash-delay:0s">
          <path d="M34 165 Q 40 112 52 56" stroke="#6B8E6E" stroke-width="2" stroke-linecap="round" />
          <path d="M52 56 C 42 42 45 20 56 12 C 66 22 65 44 52 56Z" fill="#F8FAFC" fill-opacity="0.92" />
          <path d="M52 54 C 46 38 50 24 56 16 C 60 28 59 42 52 54Z" fill="#E2E8F0" fill-opacity="0.7" />
        </g>
        <!-- Stalk 2 -->
        <g class="kash-stalk" style="--kash-speed:6.2s;--kash-delay:-1.4s">
          <path d="M76 165 Q 84 110 100 44" stroke="#5F8463" stroke-width="2.1" stroke-linecap="round" />
          <path d="M100 44 C 88 28 94 8 108 4 C 118 16 114 34 100 44Z" fill="#FFFFFF" fill-opacity="0.94" />
          <path d="M100 42 C 94 26 98 14 107 9 C 111 20 108 32 100 42Z" fill="#F1F5F9" fill-opacity="0.75" />
        </g>
        <!-- Stalk 3 -->
        <g class="kash-stalk" style="--kash-speed:5.0s;--kash-delay:-2.3s">
          <path d="M120 165 Q 130 118 148 64" stroke="#6B8E6E" stroke-width="1.8" stroke-linecap="round" />
          <path d="M148 64 C 138 50 144 30 156 24 C 165 36 160 54 148 64Z" fill="#F8FAFC" fill-opacity="0.88" />
        </g>
        <!-- Stalk 4 (short foreground) -->
        <g class="kash-stalk" style="--kash-speed:4.8s;--kash-delay:-0.8s">
          <path d="M164 165 Q 174 128 190 88" stroke="#5F8463" stroke-width="1.6" stroke-linecap="round" />
          <path d="M190 88 C 182 76 188 60 198 56 C 204 66 200 80 190 88Z" fill="#FFFFFF" fill-opacity="0.85" />
        </g>
        <!-- Subtle green grass blades at base -->
        <path d="M18 165 Q 24 134 14 114" stroke="#4D7C55" stroke-width="1.8" stroke-linecap="round" opacity="0.7" />
        <path d="M62 165 Q 72 130 88 112" stroke="#4D7C55" stroke-width="1.8" stroke-linecap="round" opacity="0.65" />
        <path d="M106 165 Q 98 136 86 122" stroke="#4D7C55" stroke-width="1.6" stroke-linecap="round" opacity="0.6" />
        <path d="M144 165 Q 156 138 172 126" stroke="#4D7C55" stroke-width="1.6" stroke-linecap="round" opacity="0.55" />
      </svg>
    `;
  }

  /**
   * Renders a single drooping ripe Bangladeshi rice panicle (পাকা ধানের শীষ)
   * with branching golden-yellow grain clusters curving naturally under grain weight.
   */
  function buildRicePanicleGroup(cx, cy, dir, scale) {
    // dir = 1 arches right, dir = -1 arches left
    const t = `translate(${cx} ${cy}) scale(${dir * scale} ${scale})`;
    return `
      <g transform="${t}">
        <!-- Graceful drooping panicle rachis & fine side branchlets -->
        <path d="M0 0 C 8 -8, 19 -8, 28 3 C 33 9, 36 15, 38 22" stroke="#B45309" stroke-width="1.25" stroke-linecap="round" fill="none" />
        <path d="M9 -5 C 14 -1, 18 4, 20 10" stroke="#CA8A04" stroke-width="0.95" stroke-linecap="round" fill="none" />
        <path d="M18 -4 C 23 1, 27 7, 29 14" stroke="#CA8A04" stroke-width="0.95" stroke-linecap="round" fill="none" />
        <path d="M26 2 C 30 7, 32 13, 33 19" stroke="#B45309" stroke-width="0.85" stroke-linecap="round" fill="none" />
        <!-- Mature golden-yellow & harvest-amber rice grains (ধানের দানা) -->
        <g stroke="#92400E" stroke-width="0.45">
          <ellipse cx="6"  cy="-4.5" rx="2.7" ry="1.45" transform="rotate(-20 6 -4.5)" fill="#EAB308" />
          <ellipse cx="11" cy="-6"   rx="2.9" ry="1.5"  transform="rotate(-8 11 -6)"   fill="#FACC15" />
          <ellipse cx="16" cy="-5.2" rx="2.9" ry="1.5"  transform="rotate(14 16 -5.2)" fill="#FDE047" />
          <ellipse cx="13" cy="-0.5" rx="2.8" ry="1.45" transform="rotate(34 13 -0.5)" fill="#D97706" />
          <ellipse cx="21" cy="-2.2" rx="3"   ry="1.55" transform="rotate(28 21 -2.2)" fill="#FACC15" />
          <ellipse cx="17" cy="4.2"  rx="2.8" ry="1.45" transform="rotate(52 17 4.2)"  fill="#EAB308" />
          <ellipse cx="25" cy="1.8"  rx="3"   ry="1.55" transform="rotate(42 25 1.8)"  fill="#FDE047" />
          <ellipse cx="21" cy="8.5"  rx="2.7" ry="1.4"  transform="rotate(64 21 8.5)"  fill="#D97706" />
          <ellipse cx="29" cy="6.2"  rx="2.9" ry="1.5"  transform="rotate(54 29 6.2)"  fill="#FACC15" />
          <ellipse cx="26" cy="11.8" rx="2.7" ry="1.4"  transform="rotate(72 26 11.8)" fill="#EAB308" />
          <ellipse cx="33" cy="11.2" rx="2.9" ry="1.5"  transform="rotate(64 33 11.2)" fill="#FDE047" />
          <ellipse cx="30" cy="16.5" rx="2.7" ry="1.4"  transform="rotate(76 30 16.5)" fill="#D97706" />
          <ellipse cx="36" cy="16.4" rx="2.8" ry="1.45" transform="rotate(74 36 16.4)" fill="#FACC15" />
          <ellipse cx="37.5" cy="21.5" rx="2.6" ry="1.35" transform="rotate(82 37.5 21.5)" fill="#EAB308" />
        </g>
      </g>
    `;
  }

  /**
   * Builds a multi-stalk ripe Bangladeshi rice paddy cluster (পাকা ধান)
   * with natural height variation, green/golden-green leaves, and heavy drooping panicles.
   */
  function buildRipePaddyClusterSvg(seed, isBackLayer) {
    const d1 = (-((seed * 0.85) % 5.2)).toFixed(2);
    const d2 = (-((seed * 1.35 + 1.4) % 5.6)).toFixed(2);
    const d3 = (-((seed * 1.05 + 2.7) % 4.9)).toFixed(2);
    const speedBase = isBackLayer ? 6.2 : 4.9;
    const s1 = (speedBase + (seed % 3) * 0.45).toFixed(2);
    const s2 = (speedBase + 0.55 + ((seed + 1) % 3) * 0.4).toFixed(2);
    const s3 = (speedBase - 0.25 + ((seed + 2) % 3) * 0.45).toFixed(2);

    // Vary stalk heights & arching direction across clusters for organic field rhythm
    const hVar = (seed % 3) * 4;
    const flip = seed % 2 === 0 ? 1 : -1;
    const stemGreen = isBackLayer ? '#4D7C0F' : '#15803D';
    const stemMid = isBackLayer ? '#65A30D' : '#4D7C0F';
    const leafGoldGreen = isBackLayer ? '#A16207' : '#84CC16';

    return `
      <svg class="paddy-cluster" viewBox="0 0 150 92" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Natural green & golden-green slender paddy leaves -->
        <path class="paddy-leaf" style="--paddy-speed:${s3}s;--paddy-delay:${d2}s" d="M26 92 Q 16 64 5 46 Q 19 60 30 92Z" fill="${stemGreen}" opacity="0.82" />
        <path class="paddy-leaf" style="--paddy-speed:${s2}s;--paddy-delay:${d1}s" d="M64 92 Q 52 58 38 40 Q 56 56 68 92Z" fill="${leafGoldGreen}" opacity="0.72" />
        <path class="paddy-leaf" style="--paddy-speed:${s1}s;--paddy-delay:${d3}s" d="M96 92 Q 112 60 130 44 Q 114 64 100 92Z" fill="${stemMid}" opacity="0.78" />
        <path class="paddy-leaf" style="--paddy-speed:${s2}s;--paddy-delay:${d2}s" d="M122 92 Q 134 68 146 54 Q 134 72 126 92Z" fill="#CA8A04" opacity="0.62" />

        <!-- Stalk 1 (Left-side mature paddy stalk) -->
        <g class="paddy-stalk" style="--paddy-speed:${s1}s;--paddy-delay:${d1}s">
          <path d="M36 92 Q 34 62 ${38 + flip * 4} ${26 + hVar}" stroke="${stemGreen}" stroke-width="1.8" stroke-linecap="round" />
          <path d="M35 66 Q 22 52 14 48" stroke="${stemMid}" stroke-width="1.35" stroke-linecap="round" />
          ${buildRicePanicleGroup(38 + flip * 4, 26 + hVar, flip, 0.92)}
        </g>

        <!-- Stalk 2 (Tall central golden paddy stalk) -->
        <g class="paddy-stalk" style="--paddy-speed:${s2}s;--paddy-delay:${d2}s">
          <path d="M78 92 Q 77 56 ${80 - flip * 5} ${16 + (hVar >> 1)}" stroke="${stemMid}" stroke-width="1.95" stroke-linecap="round" />
          <path d="M77 62 Q 92 48 104 45" stroke="#A3B834" stroke-width="1.3" stroke-linecap="round" />
          ${buildRicePanicleGroup(80 - flip * 5, 16 + (hVar >> 1), -flip, 1.04)}
        </g>

        <!-- Stalk 3 (Right-side shorter harvest stalk) -->
        <g class="paddy-stalk" style="--paddy-speed:${s3}s;--paddy-delay:${d3}s">
          <path d="M116 92 Q 114 66 ${118 + flip * 3} ${32 - (hVar >> 1)}" stroke="${stemGreen}" stroke-width="1.75" stroke-linecap="round" />
          <path d="M115 70 Q 102 58 94 55" stroke="${stemMid}" stroke-width="1.25" stroke-linecap="round" />
          ${buildRicePanicleGroup(118 + flip * 3, 32 - (hVar >> 1), flip, 0.88)}
        </g>
      </svg>
    `;
  }

  /* ─── Sitewide Christmas Theme Decor Builders (Active ONLY during Christmas dates) ─── */
  function buildChristmasGarlandSwagSvg(index) {
    const d1 = (-((index * 0.45) % 2.2)).toFixed(2);
    const d2 = (-((index * 0.75 + 0.6) % 2.4)).toFixed(2);
    const d3 = (-((index * 0.55 + 1.2) % 2.6)).toFixed(2);
    return `
      <svg class="xmas-garland-swag" viewBox="0 0 180 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Scalloped pine garland & wire -->
        <path d="M0 3 Q 90 28 180 3" stroke="#14532D" stroke-width="5.5" stroke-linecap="round" opacity="0.88" />
        <path d="M0 3 Q 90 28 180 3" stroke="#15803D" stroke-width="2.4" stroke-dasharray="5 4" stroke-linecap="round" />
        <path d="M0 5 Q 90 31 180 5" stroke="#B45309" stroke-width="0.9" opacity="0.7" />
        <!-- Holly leaves & red berries at swag joints -->
        <g transform="translate(90 17)">
          <path d="M-9 -1 C -5 -5, -1 -4, 0 0 C -3 3, -7 3, -9 -1Z" fill="#166534" />
          <path d="M9 -1 C 5 -5, 1 -4, 0 0 C 3 3, 7 3, 9 -1Z" fill="#15803D" />
          <circle cx="-1.6" cy="0.5" r="2" fill="#DC2626" />
          <circle cx="1.8" cy="0.5" r="2" fill="#EF4444" />
          <circle cx="0" cy="-1.6" r="1.8" fill="#B91C1C" />
        </g>
        <!-- Twinkling fairy light bulbs -->
        <g class="xmas-bulb" style="color:#FACC15;--bulb-speed:2.3s;--bulb-delay:${d1}s">
          <rect x="26.5" y="10" width="3" height="2.5" rx="0.6" fill="#475569" />
          <ellipse cx="28" cy="15.5" rx="2.8" ry="3.8" fill="#FDE047" stroke="#B45309" stroke-width="0.5" />
        </g>
        <g class="xmas-bulb" style="color:#EF4444;--bulb-speed:2.7s;--bulb-delay:${d2}s">
          <rect x="57.5" y="15.5" width="3" height="2.5" rx="0.6" fill="#475569" />
          <ellipse cx="59" cy="21" rx="2.8" ry="3.8" fill="#EF4444" stroke="#991B1B" stroke-width="0.5" />
        </g>
        <g class="xmas-bulb" style="color:#22C55E;--bulb-speed:2.5s;--bulb-delay:${d3}s">
          <rect x="119.5" y="15.5" width="3" height="2.5" rx="0.6" fill="#475569" />
          <ellipse cx="121" cy="21" rx="2.8" ry="3.8" fill="#22C55E" stroke="#166534" stroke-width="0.5" />
        </g>
        <g class="xmas-bulb" style="color:#38BDF8;--bulb-speed:2.9s;--bulb-delay:${d1}s">
          <rect x="150.5" y="10" width="3" height="2.5" rx="0.6" fill="#475569" />
          <ellipse cx="152" cy="15.5" rx="2.8" ry="3.8" fill="#38BDF8" stroke="#0369A1" stroke-width="0.5" />
        </g>
      </svg>
    `;
  }

  function buildChristmasTopLeftSvg() {
    // Golden Jingle Bells with crimson bow + hanging swaying Christmas baubles + holly
    return `
      <svg viewBox="0 0 120 135" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Hanging golden bell pair -->
        <g class="xmas-pendulum" style="--swing-speed:4.8s;--swing-delay:0s">
          <line x1="42" y1="0" x2="42" y2="26" stroke="#D97706" stroke-width="1.5" />
          <!-- Left bell -->
          <g transform="translate(29 34) rotate(-18)">
            <path d="M0 0 C -8 6, -12 18, -14 26 H 14 C 12 18, 8 6, 0 0Z" fill="#FACC15" stroke="#B45309" stroke-width="1.2" />
            <ellipse cx="0" cy="26" rx="14" ry="3.5" fill="#EAB308" stroke="#B45309" stroke-width="1" />
            <circle cx="0" cy="29" r="3.2" fill="#B45309" />
          </g>
          <!-- Right bell -->
          <g transform="translate(55 34) rotate(18)">
            <path d="M0 0 C -8 6, -12 18, -14 26 H 14 C 12 18, 8 6, 0 0Z" fill="#FDE047" stroke="#B45309" stroke-width="1.2" />
            <ellipse cx="0" cy="26" rx="14" ry="3.5" fill="#EAB308" stroke="#B45309" stroke-width="1" />
            <circle cx="0" cy="29" r="3.2" fill="#B45309" />
          </g>
          <!-- Holly leaves -->
          <path d="M42 26 C 30 19, 20 21, 16 28 C 26 30, 35 30, 42 26Z" fill="#15803D" />
          <path d="M42 26 C 54 19, 64 21, 68 28 C 58 30, 49 30, 42 26Z" fill="#166534" />
          <!-- Crimson ribbon bow -->
          <path d="M42 26 C 31 14, 22 24, 33 32 L 42 28 Z" fill="#DC2626" stroke="#991B1B" stroke-width="0.8" />
          <path d="M42 26 C 53 14, 62 24, 51 32 L 42 28 Z" fill="#EF4444" stroke="#991B1B" stroke-width="0.8" />
          <circle cx="42" cy="27" r="4" fill="#B91C1C" />
        </g>
        <!-- Swaying red bauble ornament -->
        <g class="xmas-pendulum" style="--swing-speed:5.4s;--swing-delay:-1.2s">
          <line x1="88" y1="0" x2="88" y2="74" stroke="#D97706" stroke-width="1.2" />
          <rect x="84" y="72" width="8" height="5" rx="1.5" fill="#EAB308" />
          <circle cx="88" cy="91" r="15" fill="#DC2626" stroke="#991B1B" stroke-width="1.2" />
          <path d="M75 91 Q 88 99 101 91" stroke="#FDE047" stroke-width="1.8" fill="none" />
          <circle cx="82" cy="84" r="3" fill="#FFFFFF" opacity="0.35" />
        </g>
      </svg>
    `;
  }

  function buildChristmasTopRightSvg() {
    // Classic Evergreen Christmas Wreath + Red Bow + Swaying Candy Cane & Gold Star
    return `
      <svg viewBox="0 0 120 135" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Hanging Evergreen Wreath -->
        <g transform="translate(70 48)">
          <line x1="0" y1="-48" x2="0" y2="-26" stroke="#D97706" stroke-width="1.5" />
          <circle cx="0" cy="0" r="24" stroke="#14532D" stroke-width="12" />
          <circle cx="0" cy="0" r="24" stroke="#15803D" stroke-width="7.5" stroke-dasharray="9 5" />
          <circle cx="0" cy="0" r="24" stroke="#22C55E" stroke-width="2.5" stroke-dasharray="4 9" opacity="0.7" />
          <!-- Gold & crimson berries around wreath -->
          <circle cx="-18" cy="-14" r="2.6" fill="#FACC15" />
          <circle cx="19"  cy="-12" r="2.6" fill="#EF4444" />
          <circle cx="-22" cy="8"   r="2.6" fill="#EF4444" />
          <circle cx="21"  cy="10"  r="2.6" fill="#FACC15" />
          <circle cx="-10" cy="21"  r="2.5" fill="#FDE047" />
          <circle cx="10"  cy="21"  r="2.5" fill="#EF4444" />
          <!-- Crimson Wreath Bow at top -->
          <path d="M0 -24 C -13 -35, -20 -22, -8 -17 L 0 -22Z" fill="#DC2626" stroke="#991B1B" stroke-width="0.8" />
          <path d="M0 -24 C 13 -35, 20 -22, 8 -17 L 0 -22Z" fill="#EF4444" stroke="#991B1B" stroke-width="0.8" />
          <path d="M-2 -21 L -9 -7 L -3 -9 L 0 -20Z" fill="#B91C1C" />
          <path d="M2 -21 L 9 -7 L 3 -9 L 0 -20Z" fill="#DC2626" />
          <circle cx="0" cy="-22" r="4" fill="#B91C1C" />
        </g>
        <!-- Swaying Candy Cane + Star -->
        <g class="xmas-pendulum" style="--swing-speed:5.2s;--swing-delay:-1.7s">
          <line x1="28" y1="0" x2="28" y2="70" stroke="#D97706" stroke-width="1.2" />
          <path d="M28 112 V 82 C 28 72, 42 72, 42 82" stroke="#FFFFFF" stroke-width="6.5" stroke-linecap="round" />
          <path d="M28 112 V 82 C 28 72, 42 72, 42 82" stroke="#DC2626" stroke-width="6.5" stroke-dasharray="5 6" stroke-linecap="round" />
          <path d="M28 112 V 82 C 28 72, 42 72, 42 82" stroke="#991B1B" stroke-width="0.7" fill="none" opacity="0.45" />
        </g>
      </svg>
    `;
  }

  function buildChristmasBottomLeftSvg() {
    // Decorated Christmas Tree with Glowing Star Topper + Wrapped Gift Boxes
    return `
      <svg viewBox="0 0 136 150" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Star Topper -->
        <path class="xmas-star-glow" d="M58 6L61.2 14.2L70 14.8L63.2 20.4L65.4 29L58 24.2L50.6 29L52.8 20.4L46 14.8L54.8 14.2L58 6Z" fill="#FACC15" stroke="#B45309" stroke-width="0.8" />
        <!-- Tree Pine Tiers -->
        <path d="M58 24 L 34 56 H 82 Z" fill="#15803D" stroke="#14532D" stroke-width="1" />
        <path d="M58 44 L 24 86 H 92 Z" fill="#166534" stroke="#14532D" stroke-width="1" />
        <path d="M58 68 L 14 120 H 102 Z" fill="#14532D" stroke="#052E16" stroke-width="1" />
        <!-- Golden Tinsel Swags -->
        <path d="M40 50 Q 58 58 76 50" stroke="#FDE047" stroke-width="1.6" stroke-linecap="round" opacity="0.85" />
        <path d="M31 78 Q 58 88 85 78" stroke="#FDE047" stroke-width="1.8" stroke-linecap="round" opacity="0.85" />
        <path d="M22 108 Q 58 120 94 108" stroke="#FDE047" stroke-width="2" stroke-linecap="round" opacity="0.85" />
        <!-- Tree Trunk -->
        <rect x="50" y="120" width="16" height="24" rx="2.5" fill="#78350F" />
        <!-- Twinkling Tree Ornaments -->
        <circle class="xmas-bulb" style="color:#EF4444;--bulb-speed:2.4s;--bulb-delay:0s" cx="50" cy="46" r="3.4" fill="#EF4444" />
        <circle class="xmas-bulb" style="color:#FACC15;--bulb-speed:2.8s;--bulb-delay:-0.8s" cx="66" cy="54" r="3.2" fill="#FACC15" />
        <circle class="xmas-bulb" style="color:#38BDF8;--bulb-speed:2.6s;--bulb-delay:-1.3s" cx="42" cy="74" r="3.5" fill="#38BDF8" />
        <circle class="xmas-bulb" style="color:#EF4444;--bulb-speed:2.2s;--bulb-delay:-0.5s" cx="72" cy="76" r="3.5" fill="#EF4444" />
        <circle class="xmas-bulb" style="color:#FDE047;--bulb-speed:3.0s;--bulb-delay:-1.7s" cx="56" cy="86" r="3.4" fill="#FDE047" />
        <circle class="xmas-bulb" style="color:#EF4444;--bulb-speed:2.5s;--bulb-delay:-0.4s" cx="34" cy="106" r="3.8" fill="#EF4444" />
        <circle class="xmas-bulb" style="color:#FACC15;--bulb-speed:2.7s;--bulb-delay:-1.1s" cx="60" cy="108" r="3.8" fill="#FACC15" />
        <circle class="xmas-bulb" style="color:#38BDF8;--bulb-speed:2.3s;--bulb-delay:-1.9s" cx="84" cy="105" r="3.6" fill="#38BDF8" />
        <!-- Gift Box 1 (Crimson + Gold Ribbon) -->
        <g transform="translate(12 120)">
          <rect x="0" y="6" width="28" height="22" rx="3" fill="#DC2626" stroke="#991B1B" stroke-width="1" />
          <rect x="11.5" y="6" width="5" height="22" fill="#FACC15" />
          <rect x="0" y="14.5" width="28" height="4.5" fill="#FACC15" />
          <path d="M14 6 C 8 0, 4 5, 11 7 Z" fill="#FDE047" />
          <path d="M14 6 C 20 0, 24 5, 17 7 Z" fill="#FACC15" />
        </g>
        <!-- Gift Box 2 (Emerald + White Ribbon) -->
        <g transform="translate(86 124)">
          <rect x="0" y="4" width="26" height="20" rx="3" fill="#15803D" stroke="#14532D" stroke-width="1" />
          <rect x="10.5" y="4" width="5" height="20" fill="#F8FAFC" />
          <rect x="0" y="11.5" width="26" height="4" fill="#F8FAFC" />
          <path d="M13 4 C 8 -1, 5 3, 10 5 Z" fill="#FFFFFF" />
          <path d="M13 4 C 18 -1, 21 3, 16 5 Z" fill="#E2E8F0" />
        </g>
      </svg>
    `;
  }

  function buildChristmasBottomRightSvg() {
    // Festive Snowman + Christmas Stocking + Gift Box
    return `
      <svg viewBox="0 0 138 122" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Cheerful Snowman -->
        <g transform="translate(86 24)">
          <!-- Hat -->
          <rect x="-12" y="1" width="24" height="4" rx="2" fill="#1E293B" />
          <rect x="-8" y="-11" width="16" height="13" rx="2" fill="#1E293B" />
          <rect x="-8" y="-2" width="16" height="3" fill="#DC2626" />
          <!-- Head -->
          <circle cx="0" cy="18" r="13" fill="#F8FAFC" stroke="#94A3B8" stroke-width="1.2" />
          <circle cx="-4.5" cy="15.5" r="1.6" fill="#0F172A" />
          <circle cx="4.5" cy="15.5" r="1.6" fill="#0F172A" />
          <!-- Carrot nose -->
          <polygon points="0,18 10,20.5 0,22" fill="#F97316" />
          <!-- Crimson Scarf -->
          <rect x="-12" y="28" width="24" height="5.5" rx="2.5" fill="#DC2626" />
          <path d="M4 32 L 10 47 L 4 48 L -1 33Z" fill="#B91C1C" />
          <!-- Body -->
          <circle cx="0" cy="54" r="22" fill="#F8FAFC" stroke="#94A3B8" stroke-width="1.2" />
          <circle cx="0" cy="46" r="2" fill="#1E293B" />
          <circle cx="0" cy="54" r="2" fill="#1E293B" />
          <circle cx="0" cy="62" r="2" fill="#1E293B" />
          <!-- Twig arms -->
          <path d="M-20 48 L -34 38" stroke="#78350F" stroke-width="2" stroke-linecap="round" />
          <path d="M20 48 L 34 38" stroke="#78350F" stroke-width="2" stroke-linecap="round" />
        </g>
        <!-- Christmas Stocking -->
        <g transform="translate(14 54)">
          <rect x="6" y="0" width="24" height="9" rx="3" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1" />
          <path d="M9 9 H 27 V 34 C 27 42, 22 48, 12 49 C 4 50, 0 44, 4 38 C 6 35, 9 34, 9 30 Z" fill="#DC2626" stroke="#991B1B" stroke-width="1" />
          <circle cx="9" cy="43" r="5" fill="#F8FAFC" opacity="0.85" />
          <path d="M18 16 L 19.3 19.2 L 22.8 19.5 L 20.1 21.8 L 21 25.2 L 18 23.4 L 15 25.2 L 15.9 21.8 L 13.2 19.5 L 16.7 19.2 Z" fill="#FACC15" />
        </g>
        <!-- Small Gold-Wrapped Present -->
        <g transform="translate(38 92)">
          <rect x="0" y="4" width="24" height="22" rx="3" fill="#EAB308" stroke="#B45309" stroke-width="1" />
          <rect x="9.5" y="4" width="5" height="22" fill="#DC2626" />
          <rect x="0" y="12.5" width="24" height="4" fill="#DC2626" />
        </g>
      </svg>
    `;
  }

  function mountChristmasThemeDecor(parentLayer) {
    const decor = document.createElement('div');
    decor.id = 'christmasThemeDecor';
    decor.className = 'xmas-theme-decor';
    decor.setAttribute('aria-hidden', 'true');

    const swagCount = window.innerWidth <= 768 ? 4 : Math.max(6, Math.ceil(window.innerWidth / 180));
    let garlandHtml = '';
    for (let i = 0; i < swagCount; i++) {
      garlandHtml += buildChristmasGarlandSwagSvg(i);
    }

    decor.innerHTML = `
      <div class="xmas-ambient-glow"></div>
      <div class="xmas-garland-bar">${garlandHtml}</div>
      <div class="xmas-corner-top xmas-decor-tl">${buildChristmasTopLeftSvg()}</div>
      <div class="xmas-corner-top xmas-decor-tr">${buildChristmasTopRightSvg()}</div>
      <div class="xmas-corner-bottom xmas-decor-bl">${buildChristmasBottomLeftSvg()}</div>
      <div class="xmas-corner-bottom xmas-decor-br">${buildChristmasBottomRightSvg()}</div>
    `;
    parentLayer.appendChild(decor);
  }

  /* ─── Sitewide New Year Decor Builders (Sky Lanterns & Fireworks — Active ONLY on New Year) ─── */
  function buildSkyLanternSvg(idx) {
    const uid = `nyLanternGrad_${idx}`;
    const palettes = [
      { top: '#EA580C', mid: '#F59E0B', bot: '#FEF08A', rim: '#B45309' },
      { top: '#DC2626', mid: '#F97316', bot: '#FDE68A', rim: '#9A3412' },
      { top: '#D97706', mid: '#FBBF24', bot: '#FEF9C3', rim: '#92400E' },
    ];
    const p = palettes[idx % palettes.length];
    return `
      <svg viewBox="0 0 44 58" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="${uid}" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stop-color="${p.top}" />
            <stop offset="55%" stop-color="${p.mid}" />
            <stop offset="100%" stop-color="${p.bot}" />
          </linearGradient>
        </defs>
        <!-- Lantern paper dome (ফানুস) -->
        <path d="M12 7 C 16 2, 28 2, 32 7 C 39 16, 40 31, 32 45 H 12 C 4 31, 5 16, 12 7 Z" fill="url(#${uid})" stroke="${p.rim}" stroke-width="1" />
        <!-- Subtle vertical paper ribs -->
        <path d="M16 5 C 12 18, 12 32, 16 45" stroke="${p.rim}" stroke-width="0.7" opacity="0.35" />
        <path d="M28 5 C 32 18, 32 32, 28 45" stroke="${p.rim}" stroke-width="0.7" opacity="0.35" />
        <!-- Inner glowing core -->
        <ellipse class="ny-lantern-flame" cx="22" cy="36" rx="7.5" ry="6.5" fill="#FEF9C3" opacity="0.88" />
        <!-- Bottom bamboo/wire ring & burner flame -->
        <ellipse cx="22" cy="45.5" rx="10" ry="2.6" fill="#78350F" stroke="${p.rim}" stroke-width="0.8" />
        <path class="ny-lantern-flame" d="M22 40 C 24 42.5, 24 45.2, 22 46.5 C 20 45.2, 20 42.5, 22 40 Z" fill="#FFFFFF" />
      </svg>
    `;
  }

  function buildFireworkBurstSvg(primaryColor, accentColor) {
    return `
      <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Outer starburst rays -->
        <g stroke="${primaryColor}" stroke-width="2" stroke-linecap="round">
          <line x1="60" y1="8"  x2="60" y2="30" />
          <line x1="60" y1="90" x2="60" y2="112" />
          <line x1="8"  y1="60" x2="30" y2="60" />
          <line x1="90" y1="60" x2="112" y2="60" />
          <line x1="23" y1="23" x2="39" y2="39" />
          <line x1="81" y1="81" x2="97" y2="97" />
          <line x1="97" y1="23" x2="81" y2="39" />
          <line x1="39" y1="81" x2="23" y2="97" />
        </g>
        <!-- Secondary angled gold/accent rays -->
        <g stroke="${accentColor}" stroke-width="1.5" stroke-linecap="round" opacity="0.9">
          <line x1="40" y1="14" x2="48" y2="33" />
          <line x1="80" y1="14" x2="72" y2="33" />
          <line x1="14" y1="40" x2="33" y2="48" />
          <line x1="106" y1="40" x2="87" y2="48" />
          <line x1="14" y1="80" x2="33" y2="72" />
          <line x1="106" y1="80" x2="87" y2="72" />
          <line x1="40" y1="106" x2="48" y2="87" />
          <line x1="80" y1="106" x2="72" y2="87" />
        </g>
        <!-- Outer sparkle tips -->
        <g fill="${accentColor}">
          <circle cx="60" cy="6"   r="2.4" />
          <circle cx="60" cy="114" r="2.4" />
          <circle cx="6"  cy="60"  r="2.4" />
          <circle cx="114" cy="60" r="2.4" />
          <circle cx="20" cy="20"  r="2.2" />
          <circle cx="100" cy="20" r="2.2" />
          <circle cx="20" cy="100" r="2.2" />
          <circle cx="100" cy="100" r="2.2" />
        </g>
        <!-- Radiant core -->
        <circle cx="60" cy="60" r="6" fill="${accentColor}" opacity="0.95" />
        <circle cx="60" cy="60" r="3" fill="#FFFFFF" />
      </svg>
    `;
  }

  function mountNewYearThemeDecor(parentLayer, reducedMotion) {
    const decor = document.createElement('div');
    decor.id = 'newYearThemeDecor';
    decor.className = 'ny-theme-decor';
    decor.setAttribute('aria-hidden', 'true');

    const ambient = document.createElement('div');
    ambient.className = 'ny-ambient-glow';
    decor.appendChild(ambient);

    if (!reducedMotion) {
      const frag = document.createDocumentFragment();

      // 1. Floating glowing sky lanterns (ফানুস)
      const lanternCount = resolveParticleCount(10, 5, 5);
      for (let i = 0; i < lanternCount; i++) {
        const lantern = document.createElement('div');
        lantern.className = 'ny-lantern';
        const bandWidth = 90 / lanternCount;
        const x = (5 + i * bandWidth + Math.random() * Math.max(2, bandWidth - 3)).toFixed(1);
        const size = (window.innerWidth <= 768 ? 22 + Math.random() * 12 : 28 + Math.random() * 16).toFixed(1);
        const duration = (15 + Math.random() * 10).toFixed(2);
        const delay = (-Math.random() * Number(duration)).toFixed(2);
        const drift = ((i % 2 === 0 ? 1 : -1) * (16 + Math.random() * 24)).toFixed(1);
        const opacity = (0.72 + Math.random() * 0.22).toFixed(2);

        lantern.style.setProperty('--lantern-x', `${x}%`);
        lantern.style.setProperty('--lantern-size', `${size}px`);
        lantern.style.setProperty('--lantern-duration', `${duration}s`);
        lantern.style.setProperty('--lantern-delay', `${delay}s`);
        lantern.style.setProperty('--lantern-drift', `${drift}px`);
        lantern.style.setProperty('--lantern-opacity', opacity);
        lantern.innerHTML = buildSkyLanternSvg(i);
        frag.appendChild(lantern);
      }

      // 2. Celebratory starburst fireworks across the upper sky
      const fireworkSpecs = [
        { x: '8%',  y: '12%', size: 122, primary: '#FACC15', accent: '#FEF08A', glow: 'rgba(250, 204, 21, 0.7)', duration: 6.2, delay: -0.8 },
        { x: '82%', y: '14%', size: 126, primary: '#38BDF8', accent: '#FDE047', glow: 'rgba(56, 189, 248, 0.65)', duration: 6.8, delay: -2.9 },
        { x: '46%', y: '10%', size: 108, primary: '#FB7185', accent: '#FDE68A', glow: 'rgba(251, 113, 133, 0.65)', duration: 7.4, delay: -4.6 },
        { x: '24%', y: '22%', size: 104, primary: '#C084FC', accent: '#FEF08A', glow: 'rgba(192, 132, 252, 0.6)', duration: 7.8, delay: -1.9 },
        { x: '70%', y: '24%', size: 112, primary: '#F59E0B', accent: '#FFFFFF', glow: 'rgba(245, 158, 11, 0.65)', duration: 6.6, delay: -5.2 },
      ];
      const fwCount = resolveParticleCount(5, 3, 3);
      for (let f = 0; f < fwCount; f++) {
        const spec = fireworkSpecs[f];
        const fw = document.createElement('div');
        fw.className = 'ny-firework';
        fw.style.setProperty('--fw-x', spec.x);
        fw.style.setProperty('--fw-y', spec.y);
        fw.style.setProperty('--fw-size', `${spec.size}px`);
        fw.style.setProperty('--fw-glow', spec.glow);
        fw.style.setProperty('--fw-duration', `${spec.duration}s`);
        fw.style.setProperty('--fw-delay', `${spec.delay}s`);
        fw.innerHTML = buildFireworkBurstSvg(spec.primary, spec.accent);
        frag.appendChild(fw);
      }

      decor.appendChild(frag);
    }

    parentLayer.appendChild(decor);
  }

  /* ─── Sitewide Durga Puja Festival Decor Builders (Active ONLY during Durga Puja dates) ─── */
  function buildPujaToranSwagSvg() {
    // Scalloped marigold flowers (গাঁদা ফুল), fresh mango leaves (আমপাতা), crimson tassels & tiny brass bell
    return `
      <svg class="puja-toran-swag" viewBox="0 0 180 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Mango leaves along swag -->
        <g fill="#15803D" stroke="#14532D" stroke-width="0.6">
          <path d="M24 9 C 20 17, 23 23, 27 27 C 30 22, 31 15, 24 9Z" />
          <path d="M56 17 C 52 25, 55 31, 59 35 C 62 30, 63 23, 56 17Z" />
          <path d="M124 17 C 128 25, 125 31, 121 35 C 118 30, 117 23, 124 17Z" />
          <path d="M156 9 C 160 17, 157 23, 153 27 C 150 22, 149 15, 156 9Z" />
        </g>
        <!-- Crimson-gold cord -->
        <path d="M0 4 Q 90 30 180 4" stroke="#B91C1C" stroke-width="2" fill="none" />
        <!-- Saffron-orange & golden-yellow marigold flowers (গাঁদা ফুল) -->
        <g stroke="#B45309" stroke-width="0.5">
          <circle cx="10"  cy="7"  r="4.6" fill="#F97316" />
          <circle cx="24"  cy="11" r="4.8" fill="#FACC15" />
          <circle cx="40"  cy="15" r="5"   fill="#EA580C" />
          <circle cx="56"  cy="18" r="4.8" fill="#F59E0B" />
          <circle cx="73"  cy="20" r="5"   fill="#F97316" />
          <circle cx="90"  cy="21" r="5.5" fill="#DC2626" stroke="#FDE047" stroke-width="1" />
          <circle cx="107" cy="20" r="5"   fill="#F97316" />
          <circle cx="124" cy="18" r="4.8" fill="#F59E0B" />
          <circle cx="140" cy="15" r="5"   fill="#EA580C" />
          <circle cx="156" cy="11" r="4.8" fill="#FACC15" />
          <circle cx="170" cy="7"  r="4.6" fill="#F97316" />
        </g>
        <!-- Center hanging brass temple bell & crimson tassel -->
        <g transform="translate(90 26)">
          <line x1="0" y1="0" x2="0" y2="4" stroke="#F59E0B" stroke-width="1.2" />
          <path d="M0 3 C -3.5 5.5, -5 9, -5.5 11.5 H 5.5 C 5 9, 3.5 5.5, 0 3Z" fill="#FACC15" stroke="#B45309" stroke-width="0.7" />
          <circle cx="0" cy="12.5" r="1.4" fill="#DC2626" />
        </g>
      </svg>
    `;
  }

  function buildPujaTopLeftSvg() {
    // Hanging Bengali brass temple bell + Shankha (conch) + crimson marigold tassel
    return `
      <svg viewBox="0 0 116 136" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g class="puja-pendulum" style="--puja-swing:5.2s;--puja-delay:0s">
          <line x1="42" y1="0" x2="42" y2="28" stroke="#D97706" stroke-width="1.6" />
          <!-- Marigold floral cluster -->
          <circle cx="42" cy="26" r="7" fill="#F97316" stroke="#B45309" stroke-width="0.8" />
          <circle cx="34" cy="31" r="5.5" fill="#FACC15" stroke="#B45309" stroke-width="0.7" />
          <circle cx="50" cy="31" r="5.5" fill="#FACC15" stroke="#B45309" stroke-width="0.7" />
          <!-- Brass Temple Bell (ঘণ্টা) -->
          <path d="M42 36 C 28 45, 22 64, 19 78 H 65 C 62 64, 56 45, 42 36Z" fill="#F59E0B" stroke="#92400E" stroke-width="1.3" />
          <path d="M24 68 H 60" stroke="#FEF08A" stroke-width="1.6" opacity="0.8" />
          <ellipse cx="42" cy="78" rx="23" ry="4.5" fill="#D97706" stroke="#92400E" stroke-width="1.1" />
          <circle cx="42" cy="83" r="4" fill="#B45309" />
          <!-- Crimson Puja tassel below bell -->
          <path d="M42 87 L 36 108 H 48 Z" fill="#DC2626" stroke="#991B1B" stroke-width="0.8" />
          <circle cx="42" cy="89" r="3" fill="#FDE047" />
        </g>
        <!-- Hanging Marigold & Red Bead Strand -->
        <g class="puja-pendulum" style="--puja-swing:5.8s;--puja-delay:-1.4s">
          <line x1="86" y1="0" x2="86" y2="96" stroke="#DC2626" stroke-width="1.2" />
          <circle cx="86" cy="24" r="5.5" fill="#F97316" stroke="#B45309" stroke-width="0.6" />
          <circle cx="86" cy="38" r="5.2" fill="#FACC15" stroke="#B45309" stroke-width="0.6" />
          <circle cx="86" cy="52" r="5.5" fill="#EA580C" stroke="#B45309" stroke-width="0.6" />
          <circle cx="86" cy="66" r="5.2" fill="#FACC15" stroke="#B45309" stroke-width="0.6" />
          <path d="M86 73 L 80 94 H 92 Z" fill="#B91C1C" />
          <circle cx="86" cy="75" r="2.8" fill="#FDE047" />
        </g>
      </svg>
    `;
  }

  function buildPujaTopRightSvg() {
    // Respectful Maa Durga Trinetra & Sacred Lotus Medallion in Red/White/Gold Alpana Halo
    return `
      <svg viewBox="0 0 116 136" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g class="puja-pendulum" style="--puja-swing:5.5s;--puja-delay:-0.9s">
          <line x1="66" y1="0" x2="66" y2="20" stroke="#D97706" stroke-width="1.6" />
          <!-- Ornate Red & Gold Medallion -->
          <circle cx="66" cy="54" r="33" fill="#7F1D1D" stroke="#F59E0B" stroke-width="2" />
          <circle cx="66" cy="54" r="28" stroke="#FEF08A" stroke-width="1" stroke-dasharray="3 3" opacity="0.85" />
          <!-- Stylized Trishul Crown -->
          <path d="M66 27 V 38" stroke="#FDE047" stroke-width="1.8" stroke-linecap="round" />
          <path d="M60 30 C 60 34.5, 63 36, 66 36 C 69 36, 72 34.5, 72 30" stroke="#FDE047" stroke-width="1.6" stroke-linecap="round" />
          <!-- Respectful Trinetra (Third Eye) -->
          <path d="M66 38 C 68 41, 68 44.5, 66 47 C 64 44.5, 64 41, 66 38Z" fill="#FEF08A" />
          <circle cx="66" cy="42.5" r="1.6" fill="#DC2626" />
          <!-- Graceful Maa Durga Eyes -->
          <path d="M46 53 C 51 48, 57 48, 62 53 C 57 57, 51 57, 46 53Z" fill="#FFFFFF" stroke="#18181B" stroke-width="1.1" />
          <circle cx="54" cy="52.8" r="2.5" fill="#18181B" />
          <path d="M70 53 C 75 48, 81 48, 86 53 C 81 57, 75 57, 70 53Z" fill="#FFFFFF" stroke="#18181B" stroke-width="1.1" />
          <circle cx="78" cy="52.8" r="2.5" fill="#18181B" />
          <!-- Blooming Sacred Lotus -->
          <path d="M66 61 C 70 67, 70 73, 66 78 C 62 73, 62 67, 66 61Z" fill="#FDA4AF" />
          <path d="M54 66 C 59 67, 62 71, 64 77 C 57 76, 54 71, 54 66Z" fill="#FB7185" />
          <path d="M78 66 C 73 67, 70 71, 68 77 C 75 76, 78 71, 78 66Z" fill="#FB7185" />
          <!-- Crimson tassel -->
          <path d="M66 88 L 60 112 H 72 Z" fill="#DC2626" stroke="#991B1B" stroke-width="0.8" />
          <circle cx="66" cy="91" r="3.2" fill="#FACC15" />
        </g>
        <!-- Left marigold strand -->
        <g class="puja-pendulum" style="--puja-swing:4.9s;--puja-delay:-2.1s">
          <line x1="22" y1="0" x2="22" y2="78" stroke="#DC2626" stroke-width="1.2" />
          <circle cx="22" cy="24" r="5" fill="#FACC15" stroke="#B45309" stroke-width="0.6" />
          <circle cx="22" cy="38" r="5.2" fill="#F97316" stroke="#B45309" stroke-width="0.6" />
          <circle cx="22" cy="52" r="5" fill="#FACC15" stroke="#B45309" stroke-width="0.6" />
          <path d="M22 59 L 17 77 H 27 Z" fill="#B91C1C" />
        </g>
      </svg>
    `;
  }

  function buildPujaBottomLeftSvg() {
    // Glowing Terracotta Clay Diya (মাটির প্রদীপ) + Sacred Pink Lotus on Alpana Base
    return `
      <svg viewBox="0 0 130 86" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Soft glowing halo around flame -->
        <circle cx="52" cy="32" r="22" fill="#FACC15" opacity="0.16" />
        <!-- Sacred Pink Lotus beside Diya -->
        <g transform="translate(92 48)">
          <path d="M0 0 C 5 8, 5 16, 0 22 C -5 16, -5 8, 0 0Z" fill="#FDA4AF" stroke="#E11D48" stroke-width="0.6" />
          <path d="M-12 6 C -6 8, -3 13, -1 22 C -8 20, -12 14, -12 6Z" fill="#FB7185" stroke="#BE123C" stroke-width="0.6" />
          <path d="M12 6 C 6 8, 3 13, 1 22 C 8 20, 12 14, 12 6Z" fill="#FB7185" stroke="#BE123C" stroke-width="0.6" />
          <path d="M-20 14 C -13 14, -8 18, -3 22 C -11 23, -17 20, -20 14Z" fill="#F43F5E" />
          <path d="M20 14 C 13 14, 8 18, 3 22 C 11 23, 17 20, 20 14Z" fill="#F43F5E" />
          <ellipse cx="0" cy="24" rx="22" ry="3.5" fill="#15803D" opacity="0.85" />
        </g>
        <!-- Flickering Diya Flame -->
        <g class="puja-diya-flame" transform="translate(52 44)">
          <path d="M0 -24 C 8 -13, 8 -4, 0 0 C -8 -4, -8 -13, 0 -24Z" fill="#F97316" />
          <path d="M0 -18 C 5 -10, 5 -3, 0 0 C -5 -3, -5 -10, 0 -18Z" fill="#FDE047" />
          <path d="M0 -10 C 2.4 -6, 2.4 -2, 0 0 C -2.4 -2, -2.4 -6, 0 -10Z" fill="#FFFFFF" />
        </g>
        <!-- Terracotta Clay Diya (প্রদীপ) -->
        <path d="M16 48 Q 52 38 88 48 C 80 68, 68 74, 52 74 C 36 74, 24 68, 16 48Z" fill="#B45309" stroke="#78350F" stroke-width="1.4" />
        <path d="M24 52 Q 52 60 80 52" stroke="#FACC15" stroke-width="1.6" stroke-dasharray="4 3" fill="none" />
        <ellipse cx="52" cy="75" rx="22" ry="4" fill="#78350F" opacity="0.7" />
      </svg>
    `;
  }

  function buildPujaBottomRightSvg() {
    // Traditional Bengali Dhak (ঢাক drum with kathi sticks) + Glowing Clay Diya
    return `
      <svg viewBox="0 0 136 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Traditional Bengali Dhak (ঢাক) tilted festively -->
        <g transform="translate(76 48) rotate(-14)">
          <!-- Drum body -->
          <path d="M-28 -16 C -10 -22, 10 -22, 28 -16 L 24 18 C 8 23, -8 23, -24 18 Z" fill="#B91C1C" stroke="#7F1D1D" stroke-width="1.3" />
          <!-- Rope lacing (traditional crisscrossed chords) -->
          <path d="M-22 -16 L -12 18 L 0 -18 L 12 18 L 22 -16" stroke="#FEF3C7" stroke-width="1.6" fill="none" opacity="0.92" />
          <path d="M-16 18 L -6 -18 L 6 18 L 16 -18" stroke="#FDE047" stroke-width="1.2" fill="none" opacity="0.8" />
          <!-- Drum heads -->
          <ellipse cx="-26" cy="1" rx="7" ry="17.5" fill="#FEF3C7" stroke="#92400E" stroke-width="1.3" />
          <ellipse cx="-26" cy="1" rx="3.2" ry="8" fill="#DC2626" opacity="0.75" />
          <ellipse cx="26"  cy="1" rx="6.5" ry="17" fill="#FDE68A" stroke="#92400E" stroke-width="1.3" />
          <!-- Decorative red & white feathers / plume -->
          <path d="M-8 -19 C -14 -32, -6 -38, 0 -22Z" fill="#F8FAFC" opacity="0.9" />
          <path d="M2 -20 C 4 -34, 14 -36, 10 -20Z" fill="#FACC15" opacity="0.9" />
          <!-- Two slender Dhak Kathi (bamboo drumsticks) -->
          <line x1="-38" y1="-22" x2="-16" y2="12" stroke="#FDE68A" stroke-width="2.2" stroke-linecap="round" />
          <line x1="-22" y1="-26" x2="-34" y2="12" stroke="#D97706" stroke-width="2.2" stroke-linecap="round" />
        </g>
        <!-- Small glowing Clay Diya beside Dhak -->
        <circle cx="28" cy="54" r="14" fill="#FACC15" opacity="0.16" />
        <g class="puja-diya-flame" transform="translate(28 64)">
          <path d="M0 -18 C 6 -9, 6 -3, 0 0 C -6 -3, -6 -9, 0 -18Z" fill="#F97316" />
          <path d="M0 -13 C 3.5 -7, 3.5 -2, 0 0 C -3.5 -2, -3.5 -7, 0 -13Z" fill="#FDE047" />
        </g>
        <path d="M6 67 Q 28 60 50 67 C 45 80, 38 85, 28 85 C 18 85, 11 80, 6 67Z" fill="#B45309" stroke="#78350F" stroke-width="1.2" />
        <path d="M12 70 Q 28 75 44 70" stroke="#FACC15" stroke-width="1.3" stroke-dasharray="3 2" fill="none" />
      </svg>
    `;
  }

  function buildShiuliFlowerSvg() {
    // Iconic Bengali Shiuli flower (শিউলি ফুল): 6 snow-white petals + bright coral-orange center/stem
    return `
      <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g fill="#FFFFFF" stroke="#E2E8F0" stroke-width="0.45">
          <ellipse cx="12" cy="5.2" rx="2.4" ry="4.4" />
          <ellipse cx="12" cy="18.8" rx="2.4" ry="4.4" />
          <ellipse cx="6.2" cy="8.6" rx="2.4" ry="4.4" transform="rotate(-60 6.2 8.6)" />
          <ellipse cx="17.8" cy="15.4" rx="2.4" ry="4.4" transform="rotate(-60 17.8 15.4)" />
          <ellipse cx="17.8" cy="8.6" rx="2.4" ry="4.4" transform="rotate(60 17.8 8.6)" />
          <ellipse cx="6.2" cy="15.4" rx="2.4" ry="4.4" transform="rotate(60 6.2 15.4)" />
        </g>
        <!-- Signature orange-coral Shiuli center tube -->
        <circle cx="12" cy="12" r="2.7" fill="#EA580C" />
        <circle cx="12" cy="12" r="1.2" fill="#FDE047" />
      </svg>
    `;
  }

  function mountDurgaPujaThemeDecor(parentLayer, reducedMotion) {
    const decor = document.createElement('div');
    decor.id = 'durgaPujaThemeDecor';
    decor.className = 'puja-theme-decor';
    decor.setAttribute('aria-hidden', 'true');

    const swagCount = window.innerWidth <= 768 ? 4 : Math.max(6, Math.ceil(window.innerWidth / 180));
    let toranHtml = '';
    for (let i = 0; i < swagCount; i++) {
      toranHtml += buildPujaToranSwagSvg();
    }

    decor.innerHTML = `
      <div class="puja-toran-bar">${toranHtml}</div>
      <div class="puja-corner-top puja-decor-tl">${buildPujaTopLeftSvg()}</div>
      <div class="puja-corner-top puja-decor-tr">${buildPujaTopRightSvg()}</div>
      <div class="puja-corner-bottom puja-decor-bl">${buildPujaBottomLeftSvg()}</div>
      <div class="puja-corner-bottom puja-decor-br">${buildPujaBottomRightSvg()}</div>
    `;

    if (!reducedMotion) {
      const shiuliCount = resolveParticleCount(16, 8, 6);
      const frag = document.createDocumentFragment();
      for (let i = 0; i < shiuliCount; i++) {
        const flower = document.createElement('span');
        flower.className = 'puja-shiuli';
        const size = (13 + Math.random() * 7).toFixed(1);
        const x = (Math.random() * 98).toFixed(1);
        const duration = (11 + Math.random() * 9).toFixed(2);
        const delay = (-Math.random() * Number(duration)).toFixed(2);
        const drift = ((i % 2 === 0 ? 1 : -1) * (16 + Math.random() * 26)).toFixed(1);
        const opacity = (0.58 + Math.random() * 0.34).toFixed(2);

        flower.style.setProperty('--shiuli-size', `${size}px`);
        flower.style.setProperty('--shiuli-x', `${x}%`);
        flower.style.setProperty('--shiuli-duration', `${duration}s`);
        flower.style.setProperty('--shiuli-delay', `${delay}s`);
        flower.style.setProperty('--shiuli-drift', `${drift}px`);
        flower.style.setProperty('--shiuli-opacity', opacity);
        flower.innerHTML = buildShiuliFlowerSvg();
        frag.appendChild(flower);
      }
      decor.appendChild(frag);
    }

    parentLayer.appendChild(decor);
  }

  /* ─── Sitewide Pohela Boishakh Decor Builders (Lal-Shada Folk Motifs — Active ONLY April 14–15) ─── */
  function buildBoishakhBuntingSwagSvg() {
    // Traditional Red & White (লাল-সাদা) Bengali New Year bunting with alpana dots & pompoms
    return `
      <svg class="boishakh-bunting-swag" viewBox="0 0 180 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Scalloped red-white festive string -->
        <path d="M0 3 Q 90 16 180 3" stroke="#DC2626" stroke-width="1.8" fill="none" />
        <!-- Alternating Lal-Shada folk triangular pennants with alpana dot motifs -->
        <polygon points="8,5 32,7 20,27" fill="#DC2626" stroke="#991B1B" stroke-width="0.7" />
        <circle cx="20" cy="14" r="2.2" fill="#FFFFFF" />
        <circle cx="20" cy="20" r="1.2" fill="#FDE047" />

        <polygon points="36,8 60,10 48,30" fill="#F8FAFC" stroke="#DC2626" stroke-width="0.9" />
        <circle cx="48" cy="17" r="2.4" fill="#DC2626" />
        <circle cx="48" cy="23" r="1.2" fill="#DC2626" />

        <polygon points="64,10 88,11 76,32" fill="#DC2626" stroke="#991B1B" stroke-width="0.7" />
        <circle cx="76" cy="19" r="2.2" fill="#FFFFFF" />
        <circle cx="76" cy="25" r="1.2" fill="#FDE047" />

        <polygon points="92,11 116,10 104,32" fill="#F8FAFC" stroke="#DC2626" stroke-width="0.9" />
        <circle cx="104" cy="19" r="2.4" fill="#DC2626" />
        <circle cx="104" cy="25" r="1.2" fill="#DC2626" />

        <polygon points="120,10 144,8 132,30" fill="#DC2626" stroke="#991B1B" stroke-width="0.7" />
        <circle cx="132" cy="17" r="2.2" fill="#FFFFFF" />
        <circle cx="132" cy="23" r="1.2" fill="#FDE047" />

        <polygon points="148,7 172,5 160,27" fill="#F8FAFC" stroke="#DC2626" stroke-width="0.9" />
        <circle cx="160" cy="14" r="2.4" fill="#DC2626" />
        <circle cx="160" cy="20" r="1.2" fill="#DC2626" />

        <!-- Tiny festive pompom tassels at tips -->
        <circle cx="20"  cy="28.5" r="1.7" fill="#F8FAFC" />
        <circle cx="48"  cy="31.5" r="1.7" fill="#DC2626" />
        <circle cx="76"  cy="33.5" r="1.7" fill="#F8FAFC" />
        <circle cx="104" cy="33.5" r="1.7" fill="#DC2626" />
        <circle cx="132" cy="31.5" r="1.7" fill="#F8FAFC" />
        <circle cx="160" cy="28.5" r="1.7" fill="#DC2626" />
      </svg>
    `;
  }

  function buildBoishakhFolkOwlSvg() {
    // Iconic Mangal Shobhajatra Bengali Folk Owl (লক্ষ্মী প্যাঁচা) in Lal-Shada & Mustard-Gold
    return `
      <svg viewBox="0 0 116 132" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g class="boishakh-pendulum" style="--bsk-swing:5.2s;--bsk-delay:0s">
          <line x1="56" y1="0" x2="56" y2="20" stroke="#DC2626" stroke-width="1.6" />
          <!-- Ear tufts -->
          <polygon points="28,28 36,16 44,26" fill="#DC2626" stroke="#991B1B" stroke-width="1" />
          <polygon points="84,28 76,16 68,26" fill="#DC2626" stroke="#991B1B" stroke-width="1" />
          <!-- Folk Owl Rounded Body -->
          <ellipse cx="56" cy="64" rx="34" ry="40" fill="#F8FAFC" stroke="#DC2626" stroke-width="2.2" />
          <!-- Red folk forehead crown & wings -->
          <path d="M24 54 C 16 66, 20 84, 30 92 C 34 78, 32 64, 24 54Z" fill="#DC2626" stroke="#991B1B" stroke-width="1" />
          <path d="M88 54 C 96 66, 92 84, 82 92 C 78 78, 80 64, 88 54Z" fill="#DC2626" stroke="#991B1B" stroke-width="1" />
          <path d="M36 28 Q 56 20 76 28 Q 56 36 36 28Z" fill="#F59E0B" />
          <!-- Iconic Big Expressive Folk Owl Eyes -->
          <circle cx="43" cy="48" r="11.5" fill="#FFFFFF" stroke="#DC2626" stroke-width="2" />
          <circle cx="69" cy="48" r="11.5" fill="#FFFFFF" stroke="#DC2626" stroke-width="2" />
          <circle cx="43" cy="48" r="6" fill="#0F172A" />
          <circle cx="69" cy="48" r="6" fill="#0F172A" />
          <circle cx="41" cy="45.8" r="2" fill="#FFFFFF" />
          <circle cx="67" cy="45.8" r="2" fill="#FFFFFF" />
          <!-- Mustard-gold folk beak -->
          <polygon points="56,53 50,62 56,68 62,62" fill="#F59E0B" stroke="#B45309" stroke-width="0.9" />
          <!-- Traditional Lal-Shada Alpana chest scallops -->
          <path d="M38 76 Q 47 84 56 76 Q 65 84 74 76" stroke="#DC2626" stroke-width="1.8" fill="none" />
          <path d="M42 86 Q 56 94 70 86" stroke="#F59E0B" stroke-width="1.8" fill="none" />
          <circle cx="56" cy="82" r="2.2" fill="#DC2626" />
          <!-- Red festive tassel below -->
          <path d="M56 104 L 49 124 H 63 Z" fill="#DC2626" stroke="#991B1B" stroke-width="0.8" />
          <circle cx="56" cy="107" r="3.2" fill="#F8FAFC" stroke="#DC2626" stroke-width="1" />
        </g>
      </svg>
    `;
  }

  function buildBoishakhHandFanSvg() {
    // Traditional Woven Bengali Hand Fan (হাতপাখা) in Lal-Shada & Mustard-Gold
    return `
      <svg viewBox="0 0 116 132" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g class="boishakh-pendulum" style="--bsk-swing:4.9s;--bsk-delay:-1.3s">
          <line x1="60" y1="0" x2="60" y2="18" stroke="#DC2626" stroke-width="1.5" />
          <!-- Woven Circular Fan Body -->
          <g transform="translate(60 56) rotate(-14)">
            <circle cx="0" cy="0" r="36" fill="#F8FAFC" stroke="#DC2626" stroke-width="3" />
            <!-- Scalloped red & gold border weave -->
            <circle cx="0" cy="0" r="30" stroke="#F59E0B" stroke-width="2" stroke-dasharray="5 4" />
            <circle cx="0" cy="0" r="22" fill="#DC2626" />
            <!-- White Alpana lotus inside fan -->
            <g fill="#FFFFFF">
              <path d="M0 -18 C 3.5 -10, 3.5 -5, 0 0 C -3.5 -5, -3.5 -10, 0 -18Z" />
              <path d="M0 18 C 3.5 10, 3.5 5, 0 0 C -3.5 5, -3.5 10, 0 18Z" />
              <path d="M-18 0 C -10 -3.5, -5 -3.5, 0 0 C -5 3.5, -10 3.5, -18 0Z" />
              <path d="M18 0 C 10 -3.5, 5 -3.5, 0 0 C 5 3.5, 10 3.5, 18 0Z" />
            </g>
            <circle cx="0" cy="0" r="5" fill="#FDE047" stroke="#991B1B" stroke-width="1" />
            <!-- Bamboo Handle -->
            <rect x="-3.5" y="34" width="7" height="34" rx="3.5" fill="#D97706" stroke="#92400E" stroke-width="1" />
            <path d="M-3.5 44 H 3.5 M-3.5 52 H 3.5" stroke="#DC2626" stroke-width="2" />
            <!-- Ribbon bow on handle -->
            <path d="M0 36 C -10 30, -14 39, -5 42 L 0 38Z" fill="#DC2626" />
            <path d="M0 36 C 10 30, 14 39, 5 42 L 0 38Z" fill="#EF4444" />
          </g>
        </g>
      </svg>
    `;
  }

  function buildBoishakhBottomLeftSvg() {
    // Traditional Bengali Ektara (একতারা) + Lal-Shada Alpana Semicircle
    return `
      <svg viewBox="0 0 132 126" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Lal-Shada Alpana Floor Arc -->
        <g opacity="0.88">
          <path d="M6 122 A 58 58 0 0 1 122 122" stroke="#DC2626" stroke-width="2" stroke-dasharray="5 4" fill="rgba(220,38,38,0.08)" />
          <path d="M22 122 A 42 42 0 0 1 106 122" stroke="#F8FAFC" stroke-width="1.8" fill="none" />
          <path d="M38 122 A 26 26 0 0 1 90 122" stroke="#DC2626" stroke-width="1.6" fill="none" />
          <circle cx="64" cy="70" r="2.6" fill="#F8FAFC" />
          <circle cx="28" cy="84" r="2.4" fill="#DC2626" />
          <circle cx="100" cy="84" r="2.4" fill="#DC2626" />
        </g>
        <!-- Classic Bengali Ektara (একতারা) tilted gracefully -->
        <g transform="translate(56 76) rotate(18)">
          <!-- Split bamboo neck -->
          <path d="M-8 10 L -3 -54 H 3 L 8 10" stroke="#D97706" stroke-width="3.2" stroke-linecap="round" fill="none" />
          <!-- Tuning peg & red festive ribbon -->
          <line x1="-10" y1="-44" x2="11" y2="-44" stroke="#92400E" stroke-width="2.6" stroke-linecap="round" />
          <path d="M2 -38 C 14 -36, 18 -26, 24 -22" stroke="#DC2626" stroke-width="2.2" stroke-linecap="round" />
          <path d="M2 -36 C 12 -30, 14 -20, 18 -14" stroke="#F8FAFC" stroke-width="1.6" stroke-linecap="round" />
          <!-- Single taut string -->
          <line x1="0" y1="-44" x2="0" y2="24" stroke="#FEF08A" stroke-width="1.2" />
          <!-- Gourd resonator body -->
          <ellipse cx="0" cy="24" rx="18" ry="15" fill="#B45309" stroke="#78350F" stroke-width="1.5" />
          <ellipse cx="0" cy="24" rx="12" ry="9.5" fill="#FEF3C7" stroke="#DC2626" stroke-width="1.2" />
          <circle cx="0" cy="24" r="3" fill="#DC2626" />
        </g>
      </svg>
    `;
  }

  function buildBoishakhBottomRightSvg() {
    // Traditional Bengali Mangal Ghat (মঙ্গল ঘট) with Mango Leaves, Coconut & Lal-Shada Alpana
    return `
      <svg viewBox="0 0 130 116" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <!-- Lal-Shada Alpana Arc behind Mangal Ghat -->
        <g opacity="0.86">
          <path d="M10 112 A 54 54 0 0 1 118 112" stroke="#F8FAFC" stroke-width="1.8" stroke-dasharray="4 4" fill="rgba(220,38,38,0.08)" />
          <path d="M24 112 A 40 40 0 0 1 104 112" stroke="#DC2626" stroke-width="1.8" fill="none" />
        </g>
        <!-- Fresh Green Mango Leaves (আমপাতা) Fan -->
        <g transform="translate(66 44)" fill="#15803D" stroke="#14532D" stroke-width="0.8">
          <path d="M0 4 C -18 -2, -28 -12, -32 -22 C -18 -20, -6 -10, 0 4Z" />
          <path d="M0 4 C -12 -10, -14 -24, -12 -34 C -4 -24, 0 -12, 0 4Z" fill="#16A34A" />
          <path d="M0 4 C 12 -10, 14 -24, 12 -34 C 4 -24, 0 -12, 0 4Z" fill="#16A34A" />
          <path d="M0 4 C 18 -2, 28 -12, 32 -22 C 18 -20, 6 -10, 0 4Z" />
        </g>
        <!-- Tender Coconut on top -->
        <ellipse cx="66" cy="36" rx="13" ry="15" fill="#92400E" stroke="#78350F" stroke-width="1.2" />
        <path d="M62 24 C 66 28, 70 28, 72 24" stroke="#F8FAFC" stroke-width="1.2" opacity="0.6" />
        <!-- Terracotta Mangal Ghat (মঙ্গল ঘট) painted in Red & White folk patterns -->
        <path d="M46 48 H 86 L 80 56 C 94 64, 96 88, 82 104 H 50 C 36 88, 38 64, 52 56 Z" fill="#DC2626" stroke="#991B1B" stroke-width="1.5" />
        <!-- Traditional White Alpana collar & folk motifs on pot -->
        <path d="M51 58 Q 66 64 81 58" stroke="#FFFFFF" stroke-width="2.2" fill="none" />
        <path d="M44 76 Q 55 70 66 76 Q 77 70 88 76" stroke="#FFFFFF" stroke-width="1.8" fill="none" />
        <path d="M46 88 Q 66 94 86 88" stroke="#FDE047" stroke-width="1.6" stroke-dasharray="4 3" fill="none" />
        <!-- Sacred white & gold dot cluster in center of pot -->
        <circle cx="66" cy="80" r="3" fill="#FFFFFF" />
        <circle cx="58" cy="81" r="1.8" fill="#FDE047" />
        <circle cx="74" cy="81" r="1.8" fill="#FDE047" />
        <!-- Base -->
        <ellipse cx="66" cy="105" rx="22" ry="4" fill="#991B1B" />
      </svg>
    `;
  }

  function mountBoishakhThemeDecor(parentLayer, reducedMotion) {
    const decor = document.createElement('div');
    decor.id = 'boishakhThemeDecor';
    decor.className = 'boishakh-theme-decor';
    decor.setAttribute('aria-hidden', 'true');

    const swagCount = window.innerWidth <= 768 ? 4 : Math.max(6, Math.ceil(window.innerWidth / 180));
    let buntingHtml = '';
    for (let i = 0; i < swagCount; i++) {
      buntingHtml += buildBoishakhBuntingSwagSvg();
    }

    decor.innerHTML = `
      <div class="boishakh-bunting-bar">${buntingHtml}</div>
      <div class="boishakh-corner-top boishakh-decor-tl">${buildBoishakhFolkOwlSvg()}</div>
      <div class="boishakh-corner-top boishakh-decor-tr">${buildBoishakhHandFanSvg()}</div>
      <div class="boishakh-corner-bottom boishakh-decor-bl">${buildBoishakhBottomLeftSvg()}</div>
      <div class="boishakh-corner-bottom boishakh-decor-br">${buildBoishakhBottomRightSvg()}</div>
    `;

    if (!reducedMotion) {
      const petalColors = ['#DC2626', '#FFFFFF', '#EF4444', '#FEF2F2', '#F59E0B'];
      const petalCount = resolveParticleCount(14, 7, 6);
      const frag = document.createDocumentFragment();
      for (let i = 0; i < petalCount; i++) {
        const petal = document.createElement('span');
        petal.className = 'boishakh-petal';
        const size = (8.5 + Math.random() * 5).toFixed(1);
        const x = (Math.random() * 98).toFixed(1);
        const duration = (10 + Math.random() * 8.5).toFixed(2);
        const delay = (-Math.random() * Number(duration)).toFixed(2);
        const drift = ((i % 2 === 0 ? 1 : -1) * (16 + Math.random() * 28)).toFixed(1);
        const opacity = (0.55 + Math.random() * 0.35).toFixed(2);

        petal.style.setProperty('--bp-size', `${size}px`);
        petal.style.setProperty('--bp-x', `${x}%`);
        petal.style.setProperty('--bp-duration', `${duration}s`);
        petal.style.setProperty('--bp-delay', `${delay}s`);
        petal.style.setProperty('--bp-drift', `${drift}px`);
        petal.style.setProperty('--bp-opacity', opacity);
        petal.style.setProperty('--bp-color', petalColors[i % petalColors.length]);
        frag.appendChild(petal);
      }
      decor.appendChild(frag);
    }

    parentLayer.appendChild(decor);
  }

  function mountSeasonLayer(seasonId, isDurgaPujaPeak, isChristmasDecor, isNewYearDecor, isBoishakhDecor) {
    teardownSeasonLayer();
    if (!CONFIG.seasons || !CONFIG.seasons.enabled) return;

    // During active Durga Puja days, always display the enhanced Sharot Durga Puja atmosphere
    const effectiveSeason = isDurgaPujaPeak ? 'autumn' : seasonId;
    const def = CONFIG.seasons.definitions[effectiveSeason];
    if (!def) return;

    const hasHolidayDecor = Boolean(isDurgaPujaPeak || isChristmasDecor || isNewYearDecor || isBoishakhDecor);

    // Summer has no seasonal visual effect; skip creating a DOM layer unless a holiday decor (e.g. Pohela Boishakh) is active
    if (effectiveSeason === 'summer' && !hasHolidayDecor) {
      document.documentElement.setAttribute('data-season', effectiveSeason);
      return;
    }

    const layer = document.createElement('div');
    layer.id = 'bangladeshSeasonLayer';
    layer.className = `bd-season-layer season-${effectiveSeason}`;
    if (isDurgaPujaPeak) layer.classList.add('is-durga-puja-peak');
    if (isChristmasDecor) layer.classList.add('is-christmas-decor');
    if (isNewYearDecor) layer.classList.add('is-new-year-decor');
    if (isBoishakhDecor) layer.classList.add('is-boishakh-decor');
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('data-season-id', effectiveSeason);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (effectiveSeason === 'summer') {
      // No seasonal visual effect in Summer (only holiday decor such as Pohela Boishakh when active)
    } else if (effectiveSeason === 'rainy') {
      const ambient = document.createElement('div');
      ambient.className = 'season-rainy-ambient';
      layer.appendChild(ambient);

      if (!reducedMotion) {
        if (def.subtleLightning) {
          const lightning = document.createElement('div');
          lightning.className = 'rain-lightning';
          layer.appendChild(lightning);
        }

        const count = resolveParticleCount(def.desktopCount, def.mobileCount, def.lowPerfCount);
        const frag = document.createDocumentFragment();
        for (let i = 0; i < count; i++) {
          const drop = document.createElement('span');
          drop.className = 'raindrop';
          const x = (Math.random() * 105).toFixed(2);
          const len = (14 + Math.random() * 14).toFixed(1);
          const width = (1 + Math.random() * 0.9).toFixed(2);
          const duration = (0.95 + Math.random() * 0.85).toFixed(2);
          const delay = (-Math.random() * Number(duration)).toFixed(2);
          const opacity = (0.24 + Math.random() * 0.34).toFixed(2);

          drop.style.setProperty('--rain-x', `${x}%`);
          drop.style.setProperty('--rain-len', `${len}px`);
          drop.style.setProperty('--rain-width', `${width}px`);
          drop.style.setProperty('--rain-duration', `${duration}s`);
          drop.style.setProperty('--rain-delay', `${delay}s`);
          drop.style.setProperty('--rain-opacity', opacity);
          frag.appendChild(drop);
        }

        const rippleCount = Math.min(def.rippleCount || 5, Math.ceil(count / 7));
        for (let r = 0; r < rippleCount; r++) {
          const ripple = document.createElement('span');
          ripple.className = 'rain-ripple';
          ripple.style.setProperty('--ripple-x', `${(8 + (84 / rippleCount) * r + Math.random() * 6).toFixed(1)}%`);
          ripple.style.setProperty('--ripple-duration', `${(2.6 + Math.random() * 1.6).toFixed(2)}s`);
          ripple.style.setProperty('--ripple-delay', `${(-Math.random() * 3).toFixed(2)}s`);
          frag.appendChild(ripple);
        }
        layer.appendChild(frag);
      }
    } else if (effectiveSeason === 'autumn') {
      // Full Sharot Durga Puja-inspired atmosphere (Kash flowers + Bengali alpana + red/white/gold)
      const peakRibbon = isDurgaPujaPeak ? '<div class="puja-peak-ribbon"></div>' : '';
      layer.innerHTML = `
        <div class="season-autumn-ambient"></div>
        ${peakRibbon}
        <div class="sharot-alpana sharot-alpana-tl">${buildAlpanaSvg()}</div>
        <div class="sharot-alpana sharot-alpana-tr">${buildAlpanaSvg()}</div>
        <div class="sharot-kash-cluster sharot-kash-left">${buildKashClusterSvg()}</div>
        <div class="sharot-kash-cluster sharot-kash-right">${buildKashClusterSvg()}</div>
      `;
    } else if (effectiveSeason === 'late_autumn') {
      // Hemonto: layered ripe golden Bangladeshi rice paddy (পাকা ধান) anchored to viewport bottom
      const ambient = document.createElement('div');
      ambient.className = 'season-hemonto-ambient';
      layer.appendChild(ambient);

      const field = document.createElement('div');
      field.className = 'hemonto-paddy-field';
      field.id = 'hemontoPaddyStrip';

      const clusters = resolveParticleCount(def.desktopClusters, def.mobileClusters, def.lowPerfClusters);

      const backLayer = document.createElement('div');
      backLayer.className = 'hemonto-paddy-layer hemonto-paddy-back';
      let backHtml = '';
      for (let i = 0; i < clusters; i++) {
        backHtml += buildRipePaddyClusterSvg(i + 5, true);
      }
      backLayer.innerHTML = backHtml;

      const frontLayer = document.createElement('div');
      frontLayer.className = 'hemonto-paddy-layer hemonto-paddy-front';
      let frontHtml = '';
      for (let i = 0; i < clusters; i++) {
        frontHtml += buildRipePaddyClusterSvg(i + 1, false);
      }
      frontLayer.innerHTML = frontHtml;

      field.appendChild(backLayer);
      field.appendChild(frontLayer);
      layer.appendChild(field);
    } else if (effectiveSeason === 'winter') {
      const ambient = document.createElement('div');
      ambient.className = 'season-winter-ambient';
      layer.appendChild(ambient);

      if (!reducedMotion) {
        const count = resolveParticleCount(def.desktopCount, def.mobileCount, def.lowPerfCount);
        const frag = document.createDocumentFragment();
        for (let i = 0; i < count; i++) {
          const flake = document.createElement('span');
          flake.className = 'snowflake';
          const size = (3 + Math.random() * 4.5).toFixed(1);
          const x = (Math.random() * 100).toFixed(2);
          const duration = (10 + Math.random() * 10).toFixed(2);
          const delay = (-Math.random() * Number(duration)).toFixed(2);
          const drift = ((Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 24)).toFixed(1);
          const opacity = (0.28 + Math.random() * 0.44).toFixed(2);

          flake.style.setProperty('--snow-size', `${size}px`);
          flake.style.setProperty('--snow-x', `${x}%`);
          flake.style.setProperty('--snow-duration', `${duration}s`);
          flake.style.setProperty('--snow-delay', `${delay}s`);
          flake.style.setProperty('--snow-drift', `${drift}px`);
          flake.style.setProperty('--snow-opacity', opacity);
          frag.appendChild(flake);
        }
        layer.appendChild(frag);

        // Mount interactive viewport-bottom snow bank, snowball rolling & mouse-tracking snow person
        if (window.__djdSnowPlayground && typeof window.__djdSnowPlayground.mount === 'function') {
          window.__djdSnowPlayground.mount();
        }
      }
    } else if (effectiveSeason === 'spring') {
      const ambient = document.createElement('div');
      ambient.className = 'season-spring-ambient';
      layer.appendChild(ambient);

      if (!reducedMotion) {
        const petalColors = ['#FB7185', '#F97316', '#FBBF24', '#F472B6', '#FB923C'];
        const count = resolveParticleCount(def.desktopCount, def.mobileCount, def.lowPerfCount);
        const frag = document.createDocumentFragment();
        for (let i = 0; i < count; i++) {
          const isLeaf = i % 3 === 0;
          const el = document.createElement('span');
          el.className = `spring-particle ${isLeaf ? 'spring-leaf' : 'spring-petal'}`;

          const size = (isLeaf ? 9 + Math.random() * 5 : 8 + Math.random() * 5).toFixed(1);
          const x = (Math.random() * 100).toFixed(2);
          const duration = (9.5 + Math.random() * 8.5).toFixed(2);
          const delay = (-Math.random() * Number(duration)).toFixed(2);
          const drift = ((Math.random() > 0.5 ? 1 : -1) * (16 + Math.random() * 32)).toFixed(1);
          const opacity = (0.38 + Math.random() * 0.36).toFixed(2);

          el.style.setProperty('--sp-size', `${size}px`);
          el.style.setProperty('--sp-x', `${x}%`);
          el.style.setProperty('--sp-duration', `${duration}s`);
          el.style.setProperty('--sp-delay', `${delay}s`);
          el.style.setProperty('--sp-drift', `${drift}px`);
          el.style.setProperty('--sp-opacity', opacity);
          if (!isLeaf) {
            el.style.setProperty('--sp-color', petalColors[i % petalColors.length]);
          }
          frag.appendChild(el);
        }
        layer.appendChild(frag);
      }
    }

    if (isDurgaPujaPeak) {
      mountDurgaPujaThemeDecor(layer, reducedMotion);
    }
    if (isChristmasDecor) {
      mountChristmasThemeDecor(layer);
    }
    if (isNewYearDecor) {
      mountNewYearThemeDecor(layer, reducedMotion);
    }
    if (isBoishakhDecor) {
      mountBoishakhThemeDecor(layer, reducedMotion);
    }

    document.body.prepend(layer);
    seasonLayerEl = layer;
    document.documentElement.setAttribute('data-season', effectiveSeason);
    if (isDurgaPujaPeak) {
      document.documentElement.setAttribute('data-durga-puja-peak', 'true');
    }
    if (isChristmasDecor) {
      document.documentElement.setAttribute('data-christmas-decor', 'true');
    }
    if (isNewYearDecor) {
      document.documentElement.setAttribute('data-new-year-decor', 'true');
    }
    if (isBoishakhDecor) {
      document.documentElement.setAttribute('data-boishakh-decor', 'true');
    }
  }

  /* ═══════════════════════════════════════════════════════
     CELEBRATION ARTWORK (Bespoke Inline SVGs)
  ═══════════════════════════════════════════════════════ */
  function getCelebrationArtworkSvg(artworkKey) {
    switch (artworkKey) {
      case 'new_year':
        return `
          <svg class="celebration-art" viewBox="0 0 68 68" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect x="2" y="2" width="64" height="64" rx="14" fill="#0F1D3A" stroke="#EAB308" stroke-opacity="0.45" />
            <!-- Gold starburst firework -->
            <g stroke="#FACC15" stroke-width="2" stroke-linecap="round">
              <line x1="34" y1="10" x2="34" y2="20" />
              <line x1="34" y1="36" x2="34" y2="46" />
              <line x1="16" y1="28" x2="26" y2="28" />
              <line x1="42" y1="28" x2="52" y2="28" />
              <line x1="21" y1="15" x2="28" y2="22" />
              <line x1="40" y1="34" x2="47" y2="41" />
              <line x1="47" y1="15" x2="40" y2="22" />
              <line x1="28" y1="34" x2="21" y2="41" />
            </g>
            <circle cx="34" cy="28" r="4" fill="#FEF08A" />
            <!-- Secondary sparkle -->
            <circle cx="17" cy="50" r="2.2" fill="#38BDF8" />
            <circle cx="51" cy="50" r="2.5" fill="#FACC15" />
            <path d="M34 49L35.5 53L39.5 54.5L35.5 56L34 60L32.5 56L28.5 54.5L32.5 53L34 49Z" fill="#FDE047" />
          </svg>
        `;

      case 'mother_language_day':
        // Respectful Shaheed Minar architectural silhouette with red sun & white floral tribute
        return `
          <svg class="celebration-art" viewBox="0 0 68 68" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect x="2" y="2" width="64" height="64" rx="14" fill="#18181B" stroke="#DC2626" stroke-opacity="0.45" />
            <!-- Crimson rising sun behind Shaheed Minar -->
            <circle cx="34" cy="31" r="15" fill="#DC2626" />
            <!-- Shaheed Minar base -->
            <rect x="11" y="51" width="46" height="4" rx="1" fill="#F8FAFC" />
            <rect x="15" y="48" width="38" height="3" rx="0.5" fill="#E2E8F0" />
            <!-- Outer short frames -->
            <path d="M16 48V34H22V48" stroke="#F8FAFC" stroke-width="2" />
            <path d="M46 48V34H52V48" stroke="#F8FAFC" stroke-width="2" />
            <!-- Inner tall frames -->
            <path d="M23 48V24H29V48" stroke="#F8FAFC" stroke-width="2" />
            <path d="M39 48V24H45V48" stroke="#F8FAFC" stroke-width="2" />
            <!-- Central tall tilted frame -->
            <path d="M30 48V17L32 13H38L36 17V48" stroke="#FFFFFF" stroke-width="2.3" stroke-linejoin="round" />
            <line x1="34" y1="15" x2="34" y2="48" stroke="#FFFFFF" stroke-width="1.3" />
            <!-- Respectful floral tribute at steps -->
            <circle cx="29" cy="57.5" r="2.2" fill="#F8FAFC" />
            <circle cx="34" cy="57.5" r="2.4" fill="#DC2626" />
            <circle cx="39" cy="57.5" r="2.2" fill="#F8FAFC" />
          </svg>
        `;

      case 'independence_day':
        // Waving Bangladesh flag + sunrise rays
        return `
          <svg class="celebration-art" viewBox="0 0 68 68" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect x="2" y="2" width="64" height="64" rx="14" fill="#062E24" stroke="#006A4E" stroke-width="1.5" />
            <!-- Pole -->
            <rect x="13" y="13" width="3" height="43" rx="1.5" fill="#E2E8F0" />
            <circle cx="14.5" cy="12" r="2.5" fill="#FBBF24" />
            <!-- Waving Bangladesh National Flag -->
            <path d="M16 16C26 12 36 20 54 15V41C36 46 26 38 16 42V16Z" fill="#006A4E" />
            <circle cx="33" cy="28.5" r="8.2" fill="#F42A41" />
            <!-- Subtle sunrise accent -->
            <path d="M22 54H54" stroke="#FBBF24" stroke-width="1.5" stroke-linecap="round" opacity="0.65" />
            <path d="M30 50H46" stroke="#34D399" stroke-width="1.5" stroke-linecap="round" opacity="0.6" />
          </svg>
        `;

      case 'pohela_boishakh':
        // Traditional Bengali red & white Alpana mandala
        return `
          <svg class="celebration-art" viewBox="0 0 68 68" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect x="2" y="2" width="64" height="64" rx="14" fill="#991B1B" stroke="#FEF2F2" stroke-opacity="0.55" />
            <circle cx="34" cy="34" r="24" stroke="#FFFFFF" stroke-width="1.5" stroke-dasharray="3 3" />
            <circle cx="34" cy="34" r="17" stroke="#FDE68A" stroke-width="1.4" />
            <g fill="#FFFFFF">
              <path d="M34 11C37 17 37 22 34 26C31 22 31 17 34 11Z" />
              <path d="M34 57C37 51 37 46 34 42C31 46 31 51 34 57Z" />
              <path d="M11 34C17 31 22 31 26 34C22 37 17 37 11 34Z" />
              <path d="M57 34C51 31 46 31 42 34C46 37 51 37 57 34Z" />
            </g>
            <g fill="#FEF08A" opacity="0.9">
              <circle cx="21" cy="21" r="2.2" />
              <circle cx="47" cy="21" r="2.2" />
              <circle cx="21" cy="47" r="2.2" />
              <circle cx="47" cy="47" r="2.2" />
            </g>
            <circle cx="34" cy="34" r="7" fill="#DC2626" stroke="#FFFFFF" stroke-width="1.8" />
            <circle cx="34" cy="34" r="2.5" fill="#FFFFFF" />
          </svg>
        `;

      case 'victory_day':
        // Visually distinct from Independence Day: Jatiyo Smriti Soudho (National Martyrs' Memorial) + Flag badge
        return `
          <svg class="celebration-art" viewBox="0 0 68 68" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect x="2" y="2" width="64" height="64" rx="14" fill="#14221C" stroke="#F42A41" stroke-opacity="0.55" />
            <!-- Rising crimson sun -->
            <circle cx="34" cy="34" r="16" fill="#F42A41" fill-opacity="0.9" />
            <!-- Jatiyo Smriti Soudho (7-pair triangular memorial silhouette) -->
            <polygon points="34,11 26,52 42,52" fill="#F8FAFC" />
            <polygon points="34,19 20,52 48,52" fill="#E2E8F0" fill-opacity="0.72" />
            <polygon points="34,27 14,52 54,52" fill="#CBD5E1" fill-opacity="0.52" />
            <polygon points="34,11 34,52 42,52" fill="#CBD5E1" />
            <!-- Emerald base & 1971 golden line -->
            <rect x="10" y="52" width="48" height="4" rx="1.5" fill="#006A4E" />
            <rect x="18" y="58" width="32" height="2" rx="1" fill="#F59E0B" opacity="0.85" />
          </svg>
        `;

      case 'durga_puja':
        // Respectful Maa Durga Trinetra & Tilak above blooming lotus with golden halo & alpana accents
        return `
          <svg class="celebration-art" viewBox="0 0 68 68" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect x="2" y="2" width="64" height="64" rx="14" fill="#7F1D1D" stroke="#F59E0B" stroke-width="1.6" />
            <!-- Golden halo -->
            <circle cx="34" cy="34" r="24" stroke="#FBBF24" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.8" />
            <!-- Stylized crown / Trishul crest -->
            <path d="M34 11V21" stroke="#FDE047" stroke-width="1.8" stroke-linecap="round" />
            <path d="M29 14C29 18 31.5 19.5 34 19.5C36.5 19.5 39 18 39 14" stroke="#FDE047" stroke-width="1.6" stroke-linecap="round" />
            <!-- Respectful Trinetra (Third Eye + Bindi) -->
            <path d="M34 21C35.8 23.5 35.8 26.5 34 28.5C32.2 26.5 32.2 23.5 34 21Z" fill="#FEF08A" />
            <circle cx="34" cy="25" r="1.4" fill="#DC2626" />
            <!-- Graceful stylized Eyes (Maa Durga motif) -->
            <path d="M16 33C20 29 26 29 30 33C26 36 20 36 16 33Z" fill="#FFFFFF" stroke="#18181B" stroke-width="1.2" />
            <circle cx="23.5" cy="32.8" r="2.2" fill="#18181B" />
            <path d="M38 33C42 29 48 29 52 33C48 36 42 36 38 33Z" fill="#FFFFFF" stroke="#18181B" stroke-width="1.2" />
            <circle cx="44.5" cy="32.8" r="2.2" fill="#18181B" />
            <!-- Blooming sacred lotus below -->
            <path d="M34 40C38 45 38 51 34 55C30 51 30 45 34 40Z" fill="#FDA4AF" />
            <path d="M23 44C28 45 31 49 32 54C26 53 23 49 23 44Z" fill="#FB7185" />
            <path d="M45 44C40 45 37 49 36 54C42 53 45 49 45 44Z" fill="#FB7185" />
            <path d="M18 55H50" stroke="#FBBF24" stroke-width="1.5" stroke-linecap="round" opacity="0.85" />
          </svg>
        `;

      case 'christmas':
      default:
        return `
          <svg class="celebration-art" viewBox="0 0 64 74" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M32 3L34.4 9.2L41 9.6L35.9 13.8L37.5 20.2L32 16.6L26.5 20.2L28.1 13.8L23 9.6L29.6 9.2L32 3Z" fill="#F59E0B" />
            <path d="M32 16L17 34H47L32 16Z" fill="#15803D" />
            <path d="M32 26L13 48H51L32 26Z" fill="#166534" />
            <path d="M32 38L9 61H55L32 38Z" fill="#14532D" />
            <rect x="27.5" y="61" width="9" height="10" rx="2" fill="#92400E" />
            <circle cx="28" cy="30" r="2.3" fill="#FBBF24" />
            <circle cx="37" cy="35" r="2.2" fill="#EF4444" />
            <circle cx="23" cy="44" r="2.4" fill="#EF4444" />
            <circle cx="34" cy="45" r="2.2" fill="#FBBF24" />
            <circle cx="42" cy="53" r="2.5" fill="#FBBF24" />
            <circle cx="21" cy="55" r="2.3" fill="#38BDF8" />
            <circle cx="32" cy="56" r="2.4" fill="#EF4444" />
          </svg>
        `;
    }
  }

  /* ═══════════════════════════════════════════════════════
     CENTRALIZED NON-BLOCKING POPUP MANAGER
  ═══════════════════════════════════════════════════════ */
  let activePopup = null;
  let activeKeyHandler = null;
  let pendingTimer = null;

  function clearPendingTimer() {
    if (pendingTimer !== null) {
      window.clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  }

  function forceRemoveActivePopup() {
    clearPendingTimer();
    if (activeKeyHandler) {
      document.removeEventListener('keydown', activeKeyHandler);
      activeKeyHandler = null;
    }
    if (activePopup) {
      activePopup.remove();
      activePopup = null;
    }
  }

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
    if (activePopup) return; // Never overlap popups
    activePopup = popupEl;
    document.body.appendChild(popupEl);

    const dismiss = () => closePopup(popupEl, onDismiss);

    popupEl.querySelectorAll('[data-notice-close]').forEach((btn) => {
      btn.addEventListener('click', dismiss);
    });

    activeKeyHandler = (e) => {
      if (e.key === 'Escape') dismiss();
    };
    document.addEventListener('keydown', activeKeyHandler);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        popupEl.classList.add('is-visible');
      });
    });
  }

  function buildPhoneNoticePopup() {
    const cfg = CONFIG.phoneNotice;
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

    const paragraphsHtml = (cfg.paragraphs || []).map((p) => `<p>${p}</p>`).join('');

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
              <span class="site-notice-eyebrow">${cfg.eyebrow}</span>
              <h2 class="site-notice-title" id="phoneNoticeTitle">${cfg.title}</h2>
            </div>
          </div>
          <button type="button" class="site-notice-close" data-notice-close aria-label="Close phone number notice">
            <i class="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </div>
        <div class="site-notice-body" id="phoneNoticeDesc">${paragraphsHtml}</div>
        <div class="site-notice-actions">
          ${whatsappButtonHtml}
          ${emailButtonHtml}
          <a href="${contactHref}" class="btn btn-outline" data-notice-close>
            <i class="fa-solid fa-paper-plane" aria-hidden="true"></i> Contact Form
          </a>
          <button type="button" class="site-notice-dismiss-link" data-notice-close>Got it</button>
        </div>
      </div>
    `;
    return popup;
  }

  function buildCelebrationPopup(cel) {
    const popup = document.createElement('aside');
    popup.id = `celebrationPopup_${cel.id}`;
    popup.className = `site-notice-popup ${cel.themeClass || ''}`;
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-modal', 'false');
    popup.setAttribute('aria-labelledby', 'celebrationPopupTitle');
    popup.setAttribute('aria-describedby', 'celebrationPopupDesc');
    popup.setAttribute('data-celebration-id', cel.id);

    const paragraphsHtml = (cel.paragraphs || []).map((p) => `<p>${p}</p>`).join('');
    const signatureHtml = cel.signature ? `<p class="celebration-signature">${cel.signature}</p>` : '';

    popup.innerHTML = `
      <div class="site-notice-accent-bar" aria-hidden="true"></div>
      <div class="site-notice-inner">
        <div class="site-notice-header" style="margin-bottom:0.65rem">
          <span class="celebration-eyebrow">${cel.eyebrow}</span>
          <button type="button" class="site-notice-close" data-notice-close aria-label="Close ${cel.title} greeting">
            <i class="fa-solid fa-xmark" aria-hidden="true"></i>
          </button>
        </div>

        <div class="celebration-hero-banner">
          ${getCelebrationArtworkSvg(cel.artwork)}
          <div class="celebration-banner-copy">
            <h2 class="site-notice-title" id="celebrationPopupTitle">${cel.title}</h2>
            ${cel.subtitle ? `<p class="celebration-subtitle">${cel.subtitle}</p>` : ''}
          </div>
        </div>

        <div class="site-notice-body" id="celebrationPopupDesc">
          ${paragraphsHtml}
          ${signatureHtml}
        </div>

        <div class="site-notice-actions">
          <button type="button" class="btn celebration-btn" data-notice-close>
            ${cel.closeLabel || 'Close'}
          </button>
        </div>
      </div>
    `;
    return popup;
  }

  /* ═══════════════════════════════════════════════════════
     COORDINATED ENGINE (Real Asia/Dhaka OR Simulated Date)
  ═══════════════════════════════════════════════════════ */
  let simulatedDhakaDate = null;

  function resolveCurrentDhakaDate() {
    return simulatedDhakaDate || getDhakaCalendarDate(new Date());
  }

  function showTopEligibleCelebration(dhakaDate) {
    if (!isHomePage()) return;
    const eligible = getEligibleCelebrations(dhakaDate);
    if (!eligible.length) return;
    // Show ONLY ONE celebration popup at a time; dismiss for the current Asia/Dhaka calendar day
    const nextCel = eligible[0];
    const popupEl = buildCelebrationPopup(nextCel);
    showPopupElement(popupEl, () => {
      markCelebrationDismissedForDate(nextCel.id, dhakaDate.ymd);
    });
  }

  function runAll(delayMs = 420) {
    forceRemoveActivePopup();

    const dhakaDate = resolveCurrentDhakaDate();
    const bengaliDate = toBengaliCalendarDate(dhakaDate);
    const durgaPujaPeak = isDurgaPujaActiveOn(dhakaDate);
    const christmasDecor = isChristmasDecorActiveOn(dhakaDate);
    const newYearDecor = isNewYearDecorActiveOn(dhakaDate);
    const boishakhDecor = isBoishakhDecorActiveOn(dhakaDate);

    // 1. Mount exactly one seasonal layer on all pages (plus holiday decor when active)
    mountSeasonLayer(bengaliDate.seasonId, durgaPujaPeak, christmasDecor, newYearDecor, boishakhDecor);

    // 2. Popups (MNP Phone Notice + all 7 Annual Celebrations) appear ONLY on the homepage
    if (!isHomePage()) return;

    // 3. Run centralized popup priority: Emergency MNP Notice (per-view) -> Eligible Celebration (daily)
    const phoneActive = Boolean(CONFIG.phoneNotice && CONFIG.phoneNotice.enabled) && !phoneNoticeDismissedThisView;

    if (phoneActive) {
      pendingTimer = window.setTimeout(() => {
        pendingTimer = null;
        const phoneEl = buildPhoneNoticePopup();
        showPopupElement(phoneEl, () => {
          phoneNoticeDismissedThisView = true;
          // After closing phone notice, check if a celebration popup is eligible today
          const latestDate = resolveCurrentDhakaDate();
          if (getEligibleCelebrations(latestDate).length > 0) {
            pendingTimer = window.setTimeout(() => {
              pendingTimer = null;
              showTopEligibleCelebration(latestDate);
            }, 320);
          }
        });
      }, delayMs);
    } else if (getEligibleCelebrations(dhakaDate).length > 0) {
      pendingTimer = window.setTimeout(() => {
        pendingTimer = null;
        showTopEligibleCelebration(dhakaDate);
      }, delayMs);
    }
  }

  // Re-evaluate reduced-motion changes live for active seasonal layer
  const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMotionMq.addEventListener('change', () => {
    const dhakaDate = resolveCurrentDhakaDate();
    const bengaliDate = toBengaliCalendarDate(dhakaDate);
    mountSeasonLayer(
      bengaliDate.seasonId,
      isDurgaPujaActiveOn(dhakaDate),
      isChristmasDecorActiveOn(dhakaDate),
      isNewYearDecorActiveOn(dhakaDate),
      isBoishakhDecorActiveOn(dhakaDate)
    );
  });

  /* ─── Controlled Date Simulation & Inspection API (for testing without altering production config) ─── */
  function simulateDate(ymdStr, options = {}) {
    const parsed = parseYmd(ymdStr);
    if (!parsed) throw new Error(`Invalid YYYY-MM-DD date: ${ymdStr}`);
    phoneNoticeDismissedThisView = false;
    simulatedDhakaDate = { ...parsed, ymd: formatYmd(parsed.year, parsed.month, parsed.day) };
    runAll(typeof options.delayMs === 'number' ? options.delayMs : 60);
    return getState();
  }

  function resetSimulation() {
    phoneNoticeDismissedThisView = false;
    simulatedDhakaDate = null;
    runAll(60);
    return getState();
  }

  function getState() {
    const dhakaDate = resolveCurrentDhakaDate();
    const bengaliDate = toBengaliCalendarDate(dhakaDate);
    const durgaPujaPeak = isDurgaPujaActiveOn(dhakaDate);
    const christmasDecorActive = isChristmasDecorActiveOn(dhakaDate);
    const newYearDecorActive = isNewYearDecorActiveOn(dhakaDate);
    const boishakhDecorActive = isBoishakhDecorActiveOn(dhakaDate);
    return {
      isHomePage: isHomePage(),
      dhakaDate,
      bengaliDate,
      durgaPujaPeak,
      christmasDecorActive,
      newYearDecorActive,
      boishakhDecorActive,
      activeSeasonLayer: seasonLayerEl ? seasonLayerEl.getAttribute('data-season-id') : null,
      activeSeasonCount: document.querySelectorAll('.bd-season-layer').length,
      eligibleCelebrations: getEligibleCelebrations(dhakaDate).map((c) => c.id),
      activePopupId: activePopup ? activePopup.id : null,
    };
  }

  window.__djdSeasonal = {
    config: CONFIG,
    isHomePage,
    getDhakaCalendarDate,
    toBengaliCalendarDate,
    isDurgaPujaActiveOn,
    isChristmasDecorActiveOn,
    isNewYearDecorActiveOn,
    isBoishakhDecorActiveOn,
    getCelebrationDailyStorageKey,
    simulateDate,
    resetSimulation,
    getState,
  };

  // Optional non-invasive preview query param (?simDate=YYYY-MM-DD) strictly for testing
  try {
    const params = new URLSearchParams(window.location.search);
    const simParam = params.get('simDate');
    if (simParam && parseYmd(simParam)) {
      const parsed = parseYmd(simParam);
      simulatedDhakaDate = { ...parsed, ymd: formatYmd(parsed.year, parsed.month, parsed.day) };
    }
  } catch {
    // Ignore URL parsing errors
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => runAll(420));
  } else {
    runAll(420);
  }
})();
