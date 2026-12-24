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
    const entry = CONFIG.durgaPujaDates && CONFIG.durgaPujaDates[dhakaDate.year];
    if (!entry || !entry.start || !entry.end) return false;
    return dhakaDate.ymd >= entry.start && dhakaDate.ymd <= entry.end;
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
    document.documentElement.removeAttribute('data-season');
    document.documentElement.removeAttribute('data-durga-puja-peak');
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

  function mountSeasonLayer(seasonId, isDurgaPujaPeak) {
    teardownSeasonLayer();
    if (!CONFIG.seasons || !CONFIG.seasons.enabled) return;

    // During active Durga Puja days, always display the enhanced Sharot Durga Puja atmosphere
    const effectiveSeason = isDurgaPujaPeak ? 'autumn' : seasonId;
    const def = CONFIG.seasons.definitions[effectiveSeason];
    if (!def) return;

    const layer = document.createElement('div');
    layer.id = 'bangladeshSeasonLayer';
    layer.className = `bd-season-layer season-${effectiveSeason}`;
    if (isDurgaPujaPeak) layer.classList.add('is-durga-puja-peak');
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('data-season-id', effectiveSeason);

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (effectiveSeason === 'summer') {
      // Warm golden sunlight — strictly NO falling particles
      layer.innerHTML = `
        <div class="season-summer-glow"></div>
        <div class="summer-sunbeams"></div>
      `;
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

    document.body.prepend(layer);
    seasonLayerEl = layer;
    document.documentElement.setAttribute('data-season', effectiveSeason);
    if (isDurgaPujaPeak) {
      document.documentElement.setAttribute('data-durga-puja-peak', 'true');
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

    // 1. Mount exactly one seasonal layer on all pages (independent of popup visibility)
    mountSeasonLayer(bengaliDate.seasonId, durgaPujaPeak);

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
    mountSeasonLayer(bengaliDate.seasonId, isDurgaPujaActiveOn(dhakaDate));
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
    return {
      isHomePage: isHomePage(),
      dhakaDate,
      bengaliDate,
      durgaPujaPeak,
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
