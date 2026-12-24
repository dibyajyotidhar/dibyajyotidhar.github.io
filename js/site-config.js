/* ═══════════════════════════════════════════════════════
   site-config.js — Centralized Configuration for dibya.tech
   Edit dates, messages, seasonal settings, or disable the
   temporary phone notice from this single file.
═══════════════════════════════════════════════════════ */

'use strict';

window.SITE_NOTICES_CONFIG = {
  /**
   * Authoritative timezone for Bangladesh's six seasons,
   * national observances, Bengali New Year, and Durga Puja.
   */
  timezone: 'Asia/Dhaka',

  /* ─────────────────────────────────────────────────────
     1. TEMPORARY PHONE NUMBER (MNP) EMERGENCY NOTICE
     Homepage-only. Shown on every visit while enabled: true;
     closing dismisses for the current page view only.
     Set enabled: false once MNP porting is complete.
  ───────────────────────────────────────────────────── */
  phoneNotice: {
    enabled: true,
    // Reuses the existing portfolio email address (never invent contact links)
    email: 'engr.dibya@gmail.com',
    // Optional: set to your existing WhatsApp link (e.g. 'https://wa.me/...') if added
    whatsappUrl: null,
    eyebrow: 'Temporary Notice',
    title: 'A Quick Note About My Phone Number',
    paragraphs: [
      'I recently ported my mobile number from Ryze to Airtel through Mobile Number Portability (MNP), and the transition is still in progress.',
      "Although some incoming calls are getting through, others may not connect. My mobile operator's customer service has advised that the complete porting process may take up to 7 days.",
      'If you are unable to reach me by phone during this period, please contact me through WhatsApp or email instead.',
      'I sincerely apologize for any inconvenience and appreciate your patience and understanding.',
    ],
  },

  /* ─────────────────────────────────────────────────────
     2. BANGLADESH SIX SEASONS (Bangla Academy 2019 Calendar)
     Month lengths in Bangladesh:
       Boishakh–Ashwin (months 0–5): 31 days each
       Kartik–Magh (months 6–9) & Chaitra (month 11): 30 days each
       Falgun (month 10): 29 days (30 in Gregorian leap years)
       1 Boishakh = April 14 every year
  ───────────────────────────────────────────────────── */
  seasons: {
    enabled: true,
    bengaliMonths: [
      { index: 0,  bn: 'বৈশাখ',     en: 'Boishakh',   season: 'summer' },
      { index: 1,  bn: 'জ্যৈষ্ঠ',    en: 'Joishtho',   season: 'summer' },
      { index: 2,  bn: 'আষাঢ়',     en: 'Asharh',     season: 'rainy' },
      { index: 3,  bn: 'শ্রাবণ',    en: 'Shrabon',    season: 'rainy' },
      { index: 4,  bn: 'ভাদ্র',     en: 'Bhadro',     season: 'autumn' },
      { index: 5,  bn: 'আশ্বিন',    en: 'Ashwin',     season: 'autumn' },
      { index: 6,  bn: 'কার্তিক',   en: 'Kartik',     season: 'late_autumn' },
      { index: 7,  bn: 'অগ্রহায়ণ', en: 'Agrahayan',  season: 'late_autumn' },
      { index: 8,  bn: 'পৌষ',       en: 'Poush',      season: 'winter' },
      { index: 9,  bn: 'মাঘ',       en: 'Magh',       season: 'winter' },
      { index: 10, bn: 'ফাল্গুন',   en: 'Falgun',     season: 'spring' },
      { index: 11, bn: 'চৈত্র',     en: 'Chaitra',    season: 'spring' },
    ],
    definitions: {
      summer: {
        id: 'summer',
        bn: 'গ্রীষ্ম',
        en: 'Summer',
        monthsBn: 'বৈশাখ – জ্যৈষ্ঠ',
        particles: false, // Warm golden sunlight only — no falling particles
      },
      rainy: {
        id: 'rainy',
        bn: 'বর্ষা',
        en: 'Rainy Season',
        monthsBn: 'আষাঢ় – শ্রাবণ',
        desktopCount: 44,
        mobileCount: 22,
        lowPerfCount: 14,
        rippleCount: 6,
        subtleLightning: true,
      },
      autumn: {
        id: 'autumn',
        bn: 'শরৎ',
        en: 'Autumn (Sharot)',
        monthsBn: 'ভাদ্র – আশ্বিন',
        // Full Durga Puja-inspired atmosphere with swaying Kash flowers & alpana
        durgaPujaInspired: true,
      },
      late_autumn: {
        id: 'late_autumn',
        bn: 'হেমন্ত',
        en: 'Late Autumn (Hemonto)',
        monthsBn: 'কার্তিক – অগ্রহায়ণ',
        // Layered ripe golden Bangladeshi rice paddy (পাকা ধান) anchored to viewport bottom
        desktopClusters: 13,
        mobileClusters: 6,
        lowPerfClusters: 6,
      },
      winter: {
        id: 'winter',
        bn: 'শীত',
        en: 'Winter',
        monthsBn: 'পৌষ – মাঘ',
        desktopCount: 36,
        mobileCount: 18,
        lowPerfCount: 12,
      },
      spring: {
        id: 'spring',
        bn: 'বসন্ত',
        en: 'Spring (Bosonto)',
        monthsBn: 'ফাল্গুন – চৈত্র',
        desktopCount: 26,
        mobileCount: 14,
        lowPerfCount: 10,
      },
    },
  },

  /* ─────────────────────────────────────────────────────
     3. ANNUAL DURGA PUJA DATES (Bangladesh / Dhaka)
     Reference: Drik Panchang (Dhaka, geoname-id=1185241)
     Shashthi through Vijayadashami (inclusive).
     Verify upcoming years against official Bangladesh
     Panjika / Puja Udjapan Parishad announcements each year.
  ───────────────────────────────────────────────────── */
  durgaPujaDates: {
    2026: { start: '2026-10-17', end: '2026-10-21', status: 'Verified (Drik Panchang Dhaka)' },
    2027: { start: '2027-10-05', end: '2027-10-10', status: 'Verified reference — confirm local Dashami Panjika in 2027' },
    2028: { start: '2028-09-24', end: '2028-09-28', status: 'Verified reference — confirm Bangladesh Panjika in 2028' },
    2029: { start: '2029-10-13', end: '2029-10-16', status: 'Verified (Drik Panchang Dhaka) — confirm Bangladesh Panjika in 2029' },
    2030: { start: '2030-10-02', end: '2030-10-06', status: 'Verified reference — confirm Bangladesh Panjika in 2030' },
    2031: { start: '2031-10-21', end: '2031-10-25', status: 'Verified reference — confirm Bangladesh Panjika in 2031' },
    2032: { start: '2032-10-10', end: '2032-10-14', status: 'Verified reference — confirm Bangladesh Panjika in 2032' },
  },

  /* ─────────────────────────────────────────────────────
     4. ANNUAL CELEBRATIONS & OCCASIONS
     Shown exclusively on the homepage (index.html).
     Dismissal persists for the current Asia/Dhaka calendar
     day via localStorage:
       celebration_dismissed_<id>_<YYYY-MM-DD>
  ───────────────────────────────────────────────────── */
  celebrations: [
    {
      id: 'new_year',
      enabled: true,
      priority: 1,
      schedule: { type: 'fixed', startMonth: 1, startDay: 1, endMonth: 1, endDay: 1 },
      themeClass: 'site-notice-new-year',
      artwork: 'new_year',
      eyebrow: 'January 1 · New Beginnings',
      title: 'Happy New Year!',
      subtitle: 'Cheers to a bright and inspiring year ahead.',
      paragraphs: [
        'May the year ahead bring new opportunities, meaningful achievements, good health, happiness, and success.',
        'Wishing you and your loved ones a wonderful year ahead!',
      ],
      signature: '— Dibya Jyoti Dhar',
      closeLabel: 'Warm Wishes',
    },
    {
      id: 'mother_language_day',
      enabled: true,
      priority: 1,
      schedule: { type: 'fixed', startMonth: 2, startDay: 21, endMonth: 2, endDay: 21 },
      themeClass: 'site-notice-language-day',
      artwork: 'mother_language_day',
      eyebrow: '২১শে ফেব্রুয়ারি · Ekushey February',
      title: 'আন্তর্জাতিক মাতৃভাষা দিবসের শ্রদ্ধাঞ্জলি।',
      subtitle: 'International Mother Language Day',
      paragraphs: [
        'Honouring the language martyrs who gave their lives for the right to speak in their mother tongue.',
        'May we always cherish, preserve, and celebrate the beauty of every language.',
      ],
      signature: '— Dibya Jyoti Dhar',
      closeLabel: 'With Respect',
    },
    {
      id: 'independence_day',
      enabled: true,
      priority: 1,
      schedule: { type: 'fixed', startMonth: 3, startDay: 26, endMonth: 3, endDay: 26 },
      themeClass: 'site-notice-independence',
      artwork: 'independence_day',
      eyebrow: 'March 26 · Bangladesh',
      title: 'Happy Independence Day, Bangladesh!',
      subtitle: 'মহান স্বাধীনতা ও জাতীয় দিবস',
      paragraphs: [
        'Remembering the courage, sacrifices, and spirit of those who fought for our freedom.',
        'May the values of independence, unity, and dignity continue to inspire generations.',
      ],
      signature: '— Dibya Jyoti Dhar',
      closeLabel: 'Close',
    },
    {
      id: 'pohela_boishakh',
      enabled: true,
      priority: 1,
      schedule: { type: 'fixed', startMonth: 4, startDay: 14, endMonth: 4, endDay: 15 },
      themeClass: 'site-notice-boishakh',
      artwork: 'pohela_boishakh',
      eyebrow: 'পহেলা বৈশাখ',
      title: 'শুভ নববর্ষ!',
      subtitle: '',
      paragraphs: [
        'নতুন বছরের নতুন আলোয় ভরে উঠুক প্রতিটি দিন। সুখ, শান্তি, সমৃদ্ধি ও আনন্দে কাটুক সবার জীবন।',
        'Wishing you a joyful and prosperous Bengali New Year!',
      ],
      signature: '— Dibya Jyoti Dhar',
      closeLabel: 'শুভ নববর্ষ',
    },
    {
      id: 'victory_day',
      enabled: true,
      priority: 1,
      schedule: { type: 'fixed', startMonth: 12, startDay: 16, endMonth: 12, endDay: 16 },
      themeClass: 'site-notice-victory',
      artwork: 'victory_day',
      eyebrow: '১৬ই ডিসেম্বর · Victory Day 1971',
      title: 'বিজয় দিবসের শুভেচ্ছা।',
      subtitle: 'Victory Day of Bangladesh',
      paragraphs: [
        'Honouring the sacrifices and bravery that brought us victory in 1971.',
        'May the spirit of freedom, courage, and unity live on forever.',
      ],
      signature: '— Dibya Jyoti Dhar',
      closeLabel: 'Close',
    },
    {
      id: 'christmas',
      enabled: true,
      priority: 1,
      // Activates annually on December 25
      schedule: { type: 'fixed', startMonth: 12, startDay: 25, endMonth: 12, endDay: 25 },
      themeClass: 'site-notice-christmas',
      artwork: 'christmas',
      eyebrow: "December 25 · Season's Greetings",
      title: 'Merry Christmas!',
      subtitle: 'Warm holiday wishes from my desk to yours.',
      paragraphs: [
        'Wishing you and your loved ones a Christmas filled with happiness, peace, warmth, and beautiful moments.',
        'May the coming year bring new opportunities, success, and prosperity.',
        'Merry Christmas and Happy Holidays!',
      ],
      signature: '— Dibya Jyoti Dhar',
      closeLabel: 'Happy Holidays',
    },
    {
      id: 'durga_puja',
      enabled: true,
      // Priority 2: appears after fixed annual celebrations if any ever overlapped
      priority: 2,
      schedule: { type: 'durga_puja' },
      themeClass: 'site-notice-durga-puja',
      artwork: 'durga_puja',
      eyebrow: 'শারদীয় দুর্গোৎসব · Sharodiya Durgotsav',
      title: 'শুভ শারদীয় দুর্গোৎসব!',
      subtitle: 'Shashthi to Vijayadashami · Bangladesh',
      paragraphs: [
        'May Maa Durga bless you and your loved ones with happiness, strength, peace, prosperity, and new beginnings.',
        'Wishing everyone a joyful and blessed Durga Puja!',
      ],
      signature: '— Dibya Jyoti Dhar',
      closeLabel: 'শুভ দুর্গোৎসব',
    },
  ],
};
