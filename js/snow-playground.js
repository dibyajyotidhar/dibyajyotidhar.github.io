/* ═══════════════════════════════════════════════════════
   snow-playground.js — Interactive Winter Snow Architecture
   Fixed to the bottom of the viewport during Winter (শীত).
   - Organic snow bank along the screen bottom that visibly
     depletes where snow is scooped or rolled
   - Drag along the snow bank (or roll an existing ball on
     snow) to grow snowballs from small up to giant boulders
   - Grab a snowball and place it ON TOP of another snowball
     (or a 2-tier snowman) to build a 2-tier or 3-tier snow
     person (side-by-side balls bump rather than auto-merge)
   - Throw/hit a snow person with a small snowball -> bounces
     off cleanly without breaking either the ball or snowman
   - Hit a snow person with a BIG snowball (r >= 25px) ->
     shatters the snow person into tumbling snowballs & puffs
   - Every snow person smoothly tracks your mouse cursor
═══════════════════════════════════════════════════════ */

'use strict';

(function initSnowPlaygroundModule() {
  const MAX_SNOWBALLS = 14;
  const MAX_SNOWMEN = 8;
  const PLAYGROUND_HEIGHT = 176; // Restored compact viewport-bottom canvas height
  const BANK_COLS = 104;
  const MIN_BALL_RADIUS = 9;
  const MAX_BALL_RADIUS = 23;    // Restored previous snowball size limit
  const BIG_BALL_RADIUS = 19;    // Big rolled snowball (>= 19px) turns a snowman back into snow

  let active = false;
  let rafId = null;
  let containerEl = null;
  let canvasEl = null;
  let ctx = null;
  let hintEl = null;
  let hintShown = false;
  let hintDismissed = false;

  let width = 0;
  let height = PLAYGROUND_HEIGHT;
  let dpr = 1;

  // Heightfield of accumulated snow along viewport bottom (in px from bottom edge)
  let snowHeights = new Float32Array(BANK_COLS);
  let baseSnowHeights = new Float32Array(BANK_COLS);

  // Physics entities
  let snowballs = [];
  let snowmen = [];
  let puffs = [];
  let nextId = 1;

  // Global mouse position (in viewport coordinates)
  const pointer = {
    x: -9999,
    y: -9999,
    inWindow: false,
  };

  // Active interaction state
  // dragState = { type: 'roll' | 'ball', ball, startX, startY, lastX, lastY, vx, vy, moved, stackTarget }
  let dragState = null;

  let lastFrameTime = 0;

  function isLightTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light';
  }

  function isReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /* ─── Snow Bank Heightfield Helpers ─── */
  function initSnowBank() {
    const mobile = width <= 768;
    const baseDepth = mobile ? 20 : 27;
    for (let i = 0; i < BANK_COLS; i++) {
      const t = i / (BANK_COLS - 1);
      const mound =
        Math.sin(t * Math.PI * 3.2 + 0.4) * (mobile ? 4 : 6.5) +
        Math.cos(t * Math.PI * 7.5 + 1.1) * (mobile ? 2 : 3.2) +
        Math.sin(t * Math.PI) * (mobile ? 2.5 : 4.5);
      baseSnowHeights[i] = Math.max(12, baseDepth + mound);
      // Start with NO snow at the bottom when the site opens; it grows organically over time
      snowHeights[i] = 0;
    }
  }

  function getBankHeightAtX(x) {
    if (width <= 0) return 22;
    const norm = Math.max(0, Math.min(1, x / width));
    const fIdx = norm * (BANK_COLS - 1);
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(BANK_COLS - 1, i0 + 1);
    const frac = fIdx - i0;
    return snowHeights[i0] * (1 - frac) + snowHeights[i1] * frac;
  }

  function getBankSurfaceY(x) {
    return height - getBankHeightAtX(x);
  }

  /**
   * Physical resting Y center for a snowball of radius r on top of the snow bank.
   * Ensures snowballs rest on the snow surface and can never be pushed/dragged underneath it.
   */
  function getSnowballFloorY(x, r) {
    return getBankSurfaceY(x) - r * 0.85;
  }

  /**
   * Visibly carves/reduces snow from the bank and returns how much snow
   * was actually harvested (0 if the spot is already bare).
   */
  function scoopSnowAtX(x, amount, spreadCols = 4) {
    if (width <= 0) return 0;
    const center = Math.round(Math.max(0, Math.min(1, x / width)) * (BANK_COLS - 1));
    let harvested = 0;
    for (let offset = -spreadCols; offset <= spreadCols; offset++) {
      const idx = center + offset;
      if (idx < 0 || idx >= BANK_COLS) continue;
      const falloff = Math.cos((offset / (spreadCols + 1)) * (Math.PI / 2));
      const available = snowHeights[idx];
      if (available <= 0.5) continue;
      const take = Math.min(available, amount * falloff);
      snowHeights[idx] = Math.max(0, available - take);
      harvested += take;
    }
    return harvested;
  }

  let elapsedSeconds = 0;

  function refillSnowBank(dt) {
    elapsedSeconds += dt;
    // Grow slowly & naturally from 0 over ~4-5 minutes, then gently refill carved tracks
    const baseRate = elapsedSeconds < 300 ? 0.095 : 0.025;
    for (let i = 0; i < BANK_COLS; i++) {
      const target = baseSnowHeights[i];
      if (snowHeights[i] < target) {
        // Subtle organic variation across columns so drifts form naturally
        const wave = 0.75 + 0.5 * Math.sin(i * 0.37 + elapsedSeconds * 0.4);
        snowHeights[i] = Math.min(target, snowHeights[i] + dt * baseRate * wave);
      }
    }
  }

  /**
   * Deposits fresh snow back onto the snow bank (e.g. when a snowman turns back into snow).
   */
  function addSnowAtX(x, amount, spreadCols = 6) {
    if (width <= 0) return;
    const maxCap = width <= 768 ? 28 : 38;
    const center = Math.round(Math.max(0, Math.min(1, x / width)) * (BANK_COLS - 1));
    for (let offset = -spreadCols; offset <= spreadCols; offset++) {
      const idx = center + offset;
      if (idx < 0 || idx >= BANK_COLS) continue;
      const falloff = Math.cos((offset / (spreadCols + 1)) * (Math.PI / 2));
      snowHeights[idx] = Math.min(maxCap, snowHeights[idx] + amount * falloff);
    }
  }

  /* ─── Snow Puff Particles ─── */
  function spawnPuff(x, y, count = 6, speedScale = 1) {
    if (isReducedMotion()) return;
    for (let i = 0; i < count; i++) {
      if (puffs.length > 95) puffs.shift();
      const angle = Math.random() * Math.PI * 2;
      const speed = (22 + Math.random() * 58) * speedScale;
      puffs.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 26 * speedScale,
        r: 1.6 + Math.random() * 3.1,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9,
      });
    }
  }

  /* ─── Entity Factories ─── */
  function createSnowball(x, y, radius = 12) {
    if (snowballs.length >= MAX_SNOWBALLS) {
      const old = snowballs.shift();
      if (old) spawnPuff(old.x, old.y, 5, 0.7);
    }
    const ball = {
      id: nextId++,
      x,
      y,
      vx: 0,
      vy: 0,
      r: Math.max(MIN_BALL_RADIUS, Math.min(MAX_BALL_RADIUS, radius)),
      dragging: false,
      squash: 1,
      rotation: 0,
      hitCooldown: 0,
    };
    snowballs.push(ball);
    return ball;
  }

  function createSnowman(x, baseR, midR, tiers = 2) {
    if (snowmen.length >= MAX_SNOWMEN) {
      const old = snowmen.shift();
      if (old) spawnPuff(old.x, old.y - 24, 10, 1.1);
    }
    const r1 = Math.max(15, Math.min(24, baseR));
    const r2 = Math.max(11, Math.min(18, midR));
    const r3 = Math.max(10, Math.min(14, r2 * 0.78));

    const scarfColors = ['#DC2626', '#0284C7', '#15803D', '#B91C1C', '#D97706'];
    const hatStyles = ['tophat', 'beanie'];

    const snowman = {
      id: nextId++,
      x,
      y: getBankSurfaceY(x) + 3,
      tiers,
      radii: tiers === 3 ? [r1, r2, r3] : [r1, r2],
      lookX: 0,
      lookY: 0,
      headTilt: 0,
      wobble: 0,
      hopOffset: 0,
      hopVel: -95,
      wavePhase: 0,
      scarfColor: scarfColors[nextId % scarfColors.length],
      hatStyle: hatStyles[nextId % hatStyles.length],
      createdAt: performance.now(),
    };
    snowmen.push(snowman);
    spawnPuff(x, snowman.y - r1, 12, 1.15);
    hideHint();
    return snowman;
  }

  function upgradeSnowmanToThreeTiers(sm, addedRadius) {
    if (sm.tiers >= 3) {
      sm.hopVel = -115;
      spawnPuff(sm.x, sm.y - getSnowmanHeight(sm), 10, 1);
      return;
    }
    const r1 = Math.max(17, Math.min(25, sm.radii[0] + 1.5));
    const r2 = Math.max(13, Math.min(19, sm.radii[1] + 1));
    const r3 = Math.max(10, Math.min(14, Math.min(addedRadius * 0.85, r2 * 0.8)));
    sm.tiers = 3;
    sm.radii = [r1, r2, r3];
    sm.hopVel = -130;
    spawnPuff(sm.x, sm.y - (r1 * 2 + r2 * 1.4), 16, 1.3);
  }

  function breakSnowmanIntoSnow(sm) {
    // Turn the entire snowman smoothly back into a burst of snow + fresh snow mound on the bank (no pieces/debris)
    const centers = getSnowmanCenters(sm);
    for (let i = 0; i < centers.length; i++) {
      spawnPuff(centers[i].x, centers[i].y, 12, 1.25);
    }
    addSnowAtX(sm.x, sm.tiers === 3 ? 13 : 9, 6);
    snowmen = snowmen.filter((s) => s !== sm);
  }

  function getSnowmanCenters(sm) {
    const baseY = sm.y + sm.hopOffset;
    const centers = [];
    let cy = baseY - sm.radii[0] * 0.82;
    centers.push({ x: sm.x, y: cy, r: sm.radii[0] });
    for (let i = 1; i < sm.radii.length; i++) {
      cy -= sm.radii[i - 1] * 0.72 + sm.radii[i] * 0.78;
      centers.push({ x: sm.x, y: cy, r: sm.radii[i] });
    }
    return centers;
  }

  function getSnowmanHeight(sm) {
    let total = 0;
    for (let i = 0; i < sm.radii.length; i++) {
      total += sm.radii[i] * (i === 0 ? 1.75 : 1.55);
    }
    return total + (sm.tiers === 3 ? 18 : 6);
  }

  function getSnowmanHeadCenter(sm) {
    const centers = getSnowmanCenters(sm);
    return centers[centers.length - 1];
  }

  /* ─── Hint Pill Helpers ─── */
  function hideHint() {
    if (hintDismissed) return;
    hintDismissed = true;
    if (hintEl) {
      hintEl.classList.remove('is-visible');
      window.setTimeout(() => {
        if (hintEl) hintEl.remove();
        hintEl = null;
      }, 300);
    }
  }

  function showHintOnce() {
    if (hintShown || hintDismissed || !containerEl) return;
    hintShown = true;
    hintEl = document.createElement('div');
    hintEl.className = 'snow-playground-hint';
    hintEl.setAttribute('aria-hidden', 'true');
    hintEl.innerHTML =
      '<i class="fa-solid fa-snowflake"></i> Roll snow to grow snowballs · Place one on top of another for a snow person · Big snowballs break snowmen!';
    containerEl.appendChild(hintEl);
    requestAnimationFrame(() => {
      if (hintEl) hintEl.classList.add('is-visible');
    });
    window.setTimeout(hideHint, 8500);
  }

  /* ─── Hit Testing & Explicit On-Top Stack Detection ─── */
  function toCanvasCoords(clientX, clientY) {
    const rect = canvasEl.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  function hitTestSnowball(cx, cy, excludeBall = null) {
    for (let i = snowballs.length - 1; i >= 0; i--) {
      const b = snowballs[i];
      if (b === excludeBall) continue;
      const dx = cx - b.x;
      const dy = cy - b.y;
      if (dx * dx + dy * dy <= (b.r + 8) * (b.r + 8)) {
        return b;
      }
    }
    return null;
  }

  function hitTestSnowman(cx, cy) {
    for (let i = snowmen.length - 1; i >= 0; i--) {
      const sm = snowmen[i];
      const h = getSnowmanHeight(sm);
      const maxR = sm.radii[0] + 10;
      if (Math.abs(cx - sm.x) <= maxR && cy <= sm.y + 8 && cy >= sm.y - h - 10) {
        return sm;
      }
    }
    return null;
  }

  /**
   * Returns a valid stack target when a grabbed ball is lifted and held
   * over another snowball or a 2-tier snowman (generous, fluent snap zone).
   */
  function findStackTarget(draggedBall) {
    // 1. Check placing on top of a 2-tier snowman (any snowball size when gently placed!)
    for (let i = snowmen.length - 1; i >= 0; i--) {
      const sm = snowmen[i];
      if (sm.tiers >= 3) continue;
      const head = getSnowmanHeadCenter(sm);
      const horizOk = Math.abs(draggedBall.x - sm.x) <= head.r + draggedBall.r + 16;
      const aboveHead =
        draggedBall.y <= head.y + head.r * 0.65 &&
        draggedBall.y >= head.y - head.r - draggedBall.r - 46;
      if (horizOk && aboveHead) {
        return { kind: 'snowman', target: sm, snapX: sm.x, snapY: head.y - head.r * 0.75 };
      }
    }

    // 2. Check placing ON TOP of another snowball (forgiving vertical & horizontal zone)
    for (let i = snowballs.length - 1; i >= 0; i--) {
      const other = snowballs[i];
      if (other === draggedBall) continue;
      const horizOk = Math.abs(draggedBall.x - other.x) <= other.r + draggedBall.r + 14;
      const aboveBall =
        draggedBall.y <= other.y + 6 &&
        draggedBall.y >= other.y - other.r - draggedBall.r - 42;
      if (horizOk && aboveBall) {
        return { kind: 'ball', target: other, snapX: other.x, snapY: other.y - other.r * 0.85 };
      }
    }

    return null;
  }

  function isOnSnowBank(cx, cy) {
    if (cx < 0 || cx > width || cy < 0 || cy > height) return false;
    const bankH = getBankHeightAtX(cx);
    if (bankH < 2.5) return false; // Bare ground where snow was already scooped away!
    const surfaceY = height - bankH;
    return cy >= surfaceY - 12 && cy <= height;
  }

  function isInteractiveTarget(clientX, clientY) {
    if (!canvasEl) return false;
    const rect = canvasEl.getBoundingClientRect();
    if (clientY < rect.top || clientY > rect.bottom) return false;
    const topEl = document.elementFromPoint(clientX, clientY);
    if (topEl && topEl.closest('.site-notice-popup, .modal-overlay, .navbar, .back-to-top')) {
      return false;
    }
    const { x, y } = toCanvasCoords(clientX, clientY);
    return Boolean(hitTestSnowball(x, y) || hitTestSnowman(x, y) || isOnSnowBank(x, y));
  }

  /**
   * Checks whether a THROWN / fast-moving snowball impacts any snowman.
   * Never triggers while gently dragging/stacking!
   * - Big snowball (r >= BIG_BALL_RADIUS) thrown fast: turns the snowman back into snow!
   * - Small snowball (r < BIG_BALL_RADIUS): bounces off intact without breaking snowman OR ball!
   */
  function checkBallVsSnowmenImpact(b) {
    if (b.dragging || b.hitCooldown > 0) return false;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed < 90) return false;

    for (let i = snowmen.length - 1; i >= 0; i--) {
      const sm = snowmen[i];
      const centers = getSnowmanCenters(sm);
      let collided = false;
      for (let c = 0; c < centers.length; c++) {
        const dx = b.x - centers[c].x;
        const dy = b.y - centers[c].y;
        const minDist = b.r + centers[c].r * 0.9;
        if (dx * dx + dy * dy < minDist * minDist) {
          collided = true;
          break;
        }
      }
      if (!collided) continue;

      if (b.r >= BIG_BALL_RADIUS && speed >= 170) {
        // BIG SNOWBALL THROWN INTO SNOWMAN -> turns the snowman back into snow!
        breakSnowmanIntoSnow(sm);
        b.vx *= 0.45;
        b.hitCooldown = 0.35;
        return true;
      } else {
        // SMALL SNOWBALL (or gentle bump) -> Snowman stays intact, snowball bounces intact!
        const pushDir = b.x < sm.x ? -1 : 1;
        b.vx = pushDir * Math.max(95, Math.abs(b.vx) * 0.55);
        b.vy = -Math.max(85, Math.abs(b.vy) * 0.35);
        b.squash = 0.82;
        b.hitCooldown = 0.3;
        sm.wobble = -pushDir * 0.2;
        sm.hopVel = -50;
        spawnPuff(b.x, b.y, 5, 0.7);
        return true;
      }
    }
    return false;
  }

  /* ─── Pointer Event Handlers ─── */
  function onPointerMove(e) {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.inWindow = true;

    if (!canvasEl) return;
    const { x, y } = toCanvasCoords(e.clientX, e.clientY);

    if (dragState) {
      const dx = x - dragState.lastX;
      const dy = y - dragState.lastY;
      const stepDist = Math.hypot(dx, dy);
      dragState.lastX = x;
      dragState.lastY = y;

      // Smoothed velocity for natural throwing & impact detection
      dragState.vx = dragState.vx * 0.45 + dx * 32 * 0.55;
      dragState.vy = dragState.vy * 0.45 + dy * 28 * 0.55;

      if (Math.hypot(x - dragState.startX, y - dragState.startY) > 4) {
        dragState.moved = true;
      }

      const b = dragState.ball;
      b.vx = dragState.vx;
      b.vy = dragState.vy;

      if (dragState.type === 'roll') {
        // Rolling along the snow bank visibly carves snow and grows the ball;
        // lifting it upward over another snowball or 2-tier snowman lets you stack in one continuous drag!
        b.x = Math.max(b.r, Math.min(width - b.r, x));
        const bankY = getBankSurfaceY(b.x);
        const floorY = getSnowballFloorY(b.x, b.r);
        b.y = Math.min(floorY, Math.max(b.r + 4, y));
        if (y > floorY) {
          if (dragState.vy > 0) dragState.vy = 0;
          b.squash = 0.92;
        } else {
          b.squash = 1;
        }
        b.rotation += dx * 0.08;

        const nearSnow = b.y >= floorY - 14;
        if (nearSnow && stepDist > 0.5 && b.r < MAX_BALL_RADIUS) {
          const spread = Math.max(2, Math.min(6, Math.round(b.r / 6)));
          const harvested = scoopSnowAtX(b.x, Math.min(2.6, stepDist * 0.14), spread);
          if (harvested > 0.05) {
            b.r = Math.min(MAX_BALL_RADIUS, b.r + Math.min(0.95, harvested * 0.065 + stepDist * 0.032));
            b.y = Math.min(getSnowballFloorY(b.x, b.r), b.y);
            if (Math.random() < 0.45) spawnPuff(b.x, bankY, 1, 0.65);
          }
        }

        // Show stack snap preview when lifted onto another snowball or 2-tier snowman in one go
        dragState.stackTarget = findStackTarget(b);
      } else if (dragState.type === 'ball') {
        // Grabbed existing snowball: physically blocked by snow surface (cannot be dragged under snow!)
        b.x = Math.max(b.r, Math.min(width - b.r, x));
        const bankY = getBankSurfaceY(b.x);
        const floorY = getSnowballFloorY(b.x, b.r);
        b.y = Math.max(b.r + 4, Math.min(floorY, y));
        if (y > floorY) {
          if (dragState.vy > 0) dragState.vy = 0;
          b.squash = 0.92;
        } else {
          b.squash = 1;
        }
        b.rotation += dx * 0.05;

        const rollingAlongSnow =
          b.y >= floorY - 12 && Math.abs(dx) > Math.abs(dy) * 1.1 && stepDist > 1;

        if (rollingAlongSnow && b.r < MAX_BALL_RADIUS) {
          const spread = Math.max(2, Math.min(6, Math.round(b.r / 6)));
          const harvested = scoopSnowAtX(b.x, Math.min(2.4, stepDist * 0.13), spread);
          if (harvested > 0.05) {
            b.r = Math.min(MAX_BALL_RADIUS, b.r + Math.min(0.85, harvested * 0.055 + stepDist * 0.026));
            b.y = Math.min(getSnowballFloorY(b.x, b.r), b.y);
            if (Math.random() < 0.35) spawnPuff(b.x, bankY, 1, 0.6);
          }
        }

        // Update visual snap indicator when held directly over a valid stacking target
        dragState.stackTarget = findStackTarget(b);
      }
      return;
    }

    const overInteractive = isInteractiveTarget(e.clientX, e.clientY);
    if (overInteractive) {
      document.body.style.cursor = hitTestSnowball(x, y) ? 'grab' : 'pointer';
      if (isOnSnowBank(x, y) && !hintShown) {
        showHintOnce();
      }
    } else if (document.body.style.cursor === 'grab' || document.body.style.cursor === 'pointer') {
      document.body.style.cursor = '';
    }
  }

  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (!canvasEl) return;
    if (!isInteractiveTarget(e.clientX, e.clientY)) return;

    const { x, y } = toCanvasCoords(e.clientX, e.clientY);

    // 1. Grab existing snowball to lift/stack, roll bigger, or throw!
    const hitBall = hitTestSnowball(x, y);
    if (hitBall) {
      e.preventDefault();
      hitBall.dragging = true;
      hitBall.vx = 0;
      hitBall.vy = 0;
      dragState = {
        type: 'ball',
        ball: hitBall,
        startX: x,
        startY: y,
        lastX: x,
        lastY: y,
        vx: 0,
        vy: 0,
        moved: false,
        stackTarget: null,
      };
      document.body.style.cursor = 'grabbing';
      hideHint();
      return;
    }

    // 2. Tap a built snow person -> cute hop & wave!
    const hitSm = hitTestSnowman(x, y);
    if (hitSm) {
      e.preventDefault();
      hitSm.hopVel = -115;
      hitSm.wavePhase = 1.0;
      spawnPuff(hitSm.x, hitSm.y - getSnowmanHeight(hitSm) * 0.6, 7, 0.85);
      return;
    }

    // 3. Scoop snow from the bank (visibly reducing the snow bank!) to roll a new snowball
    if (isOnSnowBank(x, y)) {
      e.preventDefault();
      const harvested = scoopSnowAtX(x, 6.5, 4);
      if (harvested < 0.5) return;

      const startY = getSnowballFloorY(x, 10.5);
      const newBall = createSnowball(x, startY, 10.5);
      newBall.dragging = true;
      spawnPuff(x, getBankSurfaceY(x), 7, 0.85);
      dragState = {
        type: 'roll',
        ball: newBall,
        startX: x,
        startY: y,
        lastX: x,
        lastY: y,
        vx: 0,
        vy: 0,
        moved: false,
        stackTarget: null,
      };
      document.body.style.cursor = 'grabbing';
      hideHint();
    }
  }

  function onPointerUp() {
    if (!dragState) return;
    const state = dragState;
    dragState = null;
    document.body.style.cursor = '';

    const b = state.ball;
    if (!b) return;
    b.dragging = false;

    // Quick click on snow bank without dragging -> small ready snowball
    if (state.type === 'roll' && !state.moved) {
      b.r = 13;
      b.vx = 0;
      b.vy = -50;
      return;
    }

    // Allow stacking in ONE continuous drag (roll -> lift onto target) OR grab -> lift onto target!
    if (state.type === 'ball' || (state.type === 'roll' && state.moved)) {
      const releaseSpeed = Math.hypot(state.vx, state.vy);
      const stack = state.stackTarget || findStackTarget(b);

      // Fluent placement on top -> build or upgrade snowman!
      if (stack && releaseSpeed < 460) {
        if (stack.kind === 'snowman') {
          snowballs = snowballs.filter((item) => item !== b);
          upgradeSnowmanToThreeTiers(stack.target, b.r);
          return;
        }
        if (stack.kind === 'ball') {
          const baseBall = stack.target;
          const baseR = Math.max(baseBall.r, b.r);
          const headR = Math.min(baseBall.r, b.r) * 0.82;
          const spawnX = baseBall.x;
          snowballs = snowballs.filter((item) => item !== b && item !== baseBall);
          createSnowman(spawnX, baseR, headR, 2);
          return;
        }
      }
    }

    // Release with natural throw/roll velocity (so you can throw small or big snowballs!)
    b.vx = Math.max(-680, Math.min(680, state.vx * 0.72));
    b.vy = Math.max(-520, Math.min(320, state.vy * 0.65));
  }

  function onDoubleClick(e) {
    if (!canvasEl) return;
    const { x, y } = toCanvasCoords(e.clientX, e.clientY);
    const hitSm = hitTestSnowman(x, y);
    if (hitSm) {
      spawnPuff(hitSm.x, hitSm.y - getSnowmanHeight(hitSm) * 0.5, 16, 1.2);
      snowmen = snowmen.filter((s) => s !== hitSm);
    }
  }

  function onPointerLeave() {
    pointer.inWindow = false;
    if (dragState) onPointerUp();
  }

  /* ─── Physics & Mouse-Tracking Update Loop ─── */
  function update(dt) {
    refillSnowBank(dt);

    // 1. Update loose snowballs
    for (let i = 0; i < snowballs.length; i++) {
      const b = snowballs[i];
      if (b.hitCooldown > 0) b.hitCooldown = Math.max(0, b.hitCooldown - dt);
      if (b.dragging) continue;

      b.vy += 640 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= Math.pow(0.24, dt);
      b.rotation += b.vx * dt * 0.04;

      if (b.x < b.r + 4) { b.x = b.r + 4; b.vx = Math.abs(b.vx) * 0.45; }
      if (b.x > width - b.r - 4) { b.x = width - b.r - 4; b.vx = -Math.abs(b.vx) * 0.45; }

      const floorY = getSnowballFloorY(b.x, b.r);
      if (b.y > floorY) {
        if (b.vy > 80) {
          b.squash = 0.85;
          spawnPuff(b.x, floorY + b.r * 0.5, 3, 0.5);
        }
        b.y = floorY;
        b.vy = -b.vy * 0.24;
        if (Math.abs(b.vy) < 14) b.vy = 0;
      }

      b.squash += (1 - b.squash) * Math.min(1, dt * 10);

      // Check thrown snowball impact against snowmen!
      checkBallVsSnowmenImpact(b);
    }

    // 2. Gentle side-by-side separation between loose snowballs (never auto-merge on ground!)
    for (let i = 0; i < snowballs.length; i++) {
      const a = snowballs[i];
      if (a.dragging) continue;
      for (let j = i + 1; j < snowballs.length; j++) {
        const b = snowballs[j];
        if (b.dragging) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = a.r + b.r;
        if (dist < minDist) {
          const overlap = (minDist - dist) * 0.5;
          const nx = dx / dist;
          a.x = Math.max(a.r + 4, Math.min(width - a.r - 4, a.x - nx * overlap));
          b.x = Math.max(b.r + 4, Math.min(width - b.r - 4, b.x + nx * overlap));
        }
      }
    }

    // 3. Update snow people (hop, wobble, and smooth cursor tracking)
    const canvasRect = canvasEl ? canvasEl.getBoundingClientRect() : null;
    for (let i = 0; i < snowmen.length; i++) {
      const sm = snowmen[i];
      sm.y = getBankSurfaceY(sm.x) + 4;

      if (sm.hopOffset < 0 || sm.hopVel !== 0) {
        sm.hopVel += 520 * dt;
        sm.hopOffset += sm.hopVel * dt;
        if (sm.hopOffset >= 0) {
          sm.hopOffset = 0;
          sm.hopVel = 0;
        }
      }

      if (Math.abs(sm.wobble) > 0.002) {
        sm.wobble *= Math.pow(0.06, dt);
      } else {
        sm.wobble = 0;
      }

      if (sm.wavePhase > 0) {
        sm.wavePhase = Math.max(0, sm.wavePhase - dt * 1.4);
      }

      const head = getSnowmanHeadCenter(sm);
      let targetLookX = 0;
      let targetLookY = 0;
      let targetTilt = 0;

      if (pointer.inWindow && canvasRect) {
        const headScreenX = canvasRect.left + head.x;
        const headScreenY = canvasRect.top + head.y;
        const dx = pointer.x - headScreenX;
        const dy = pointer.y - headScreenY;
        const dist = Math.hypot(dx, dy) || 1;
        const clampDist = Math.min(dist, 240) / 240;

        targetLookX = (dx / dist) * clampDist;
        targetLookY = (dy / dist) * clampDist;
        targetTilt = targetLookX * 0.14;

        if (dist < 110 && sm.wavePhase < 0.25) {
          sm.wavePhase = 0.5;
        }
      }

      const ease = Math.min(1, dt * 9);
      sm.lookX += (targetLookX - sm.lookX) * ease;
      sm.lookY += (targetLookY - sm.lookY) * ease;
      sm.headTilt += (targetTilt - sm.headTilt) * ease;
    }

    // 4. Update snow puffs
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.life -= dt;
      if (p.life <= 0) { puffs.splice(i, 1); continue; }
      p.vy += 120 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  /* ─── Crisp Canvas Rendering ─── */
  function drawSnowSphere(x, y, r, light, squash = 1, isBigHighlight = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(2 - squash, squash);

    const grad = ctx.createRadialGradient(-r * 0.32, -r * 0.35, r * 0.12, 0, 0, r * 1.05);
    if (light) {
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.68, '#F1F5F9');
      grad.addColorStop(1, '#CBD5E1');
    } else {
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.65, '#E2E8F0');
      grad.addColorStop(1, '#94A3B8');
    }

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.lineWidth = light ? 1.2 : 0.9;
    ctx.strokeStyle = isBigHighlight
      ? 'rgba(56, 189, 248, 0.7)'
      : light
        ? 'rgba(100, 116, 139, 0.45)'
        : 'rgba(203, 213, 225, 0.48)';
    ctx.stroke();
    ctx.restore();
  }

  function drawSnowBank(light) {
    let maxH = 0;
    for (let i = 0; i < BANK_COLS; i++) {
      if (snowHeights[i] > maxH) maxH = snowHeights[i];
    }
    if (maxH < 0.35) return; // Completely clean screen bottom at page open!

    ctx.save();
    // Subtle back drift ridge
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let i = 0; i < BANK_COLS; i++) {
      const x = (i / (BANK_COLS - 1)) * width;
      const h = snowHeights[i] > 1 ? snowHeights[i] + 3 : 0;
      const y = height - h;
      if (i === 0) ctx.lineTo(x, y);
      else {
        const prevX = ((i - 1) / (BANK_COLS - 1)) * width;
        const prevH = snowHeights[i - 1] > 1 ? snowHeights[i - 1] + 3 : 0;
        const prevY = height - prevH;
        ctx.quadraticCurveTo(prevX, prevY, (prevX + x) * 0.5, (prevY + y) * 0.5);
      }
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = light ? 'rgba(203, 213, 225, 0.52)' : 'rgba(148, 163, 184, 0.28)';
    ctx.fill();

    // Foreground smooth snow bank (shows carved dips cleanly!)
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let i = 0; i < BANK_COLS; i++) {
      const x = (i / (BANK_COLS - 1)) * width;
      const y = height - snowHeights[i];
      if (i === 0) ctx.lineTo(x, y);
      else {
        const prevX = ((i - 1) / (BANK_COLS - 1)) * width;
        const prevY = height - snowHeights[i - 1];
        ctx.quadraticCurveTo(prevX, prevY, (prevX + x) * 0.5, (prevY + y) * 0.5);
      }
    }
    ctx.lineTo(width, height);
    ctx.closePath();

    const bankGrad = ctx.createLinearGradient(0, height - 38, 0, height);
    if (light) {
      bankGrad.addColorStop(0, '#FFFFFF');
      bankGrad.addColorStop(0.6, '#F1F5F9');
      bankGrad.addColorStop(1, '#E2E8F0');
    } else {
      bankGrad.addColorStop(0, '#F8FAFC');
      bankGrad.addColorStop(0.55, '#E2E8F0');
      bankGrad.addColorStop(1, '#CBD5E1');
    }
    ctx.fillStyle = bankGrad;
    ctx.fill();

    ctx.strokeStyle = light ? 'rgba(100, 116, 139, 0.44)' : 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = light ? 1.2 : 1.1;
    ctx.stroke();
    ctx.restore();
  }

  function drawSnowman(sm, light) {
    const centers = getSnowmanCenters(sm);
    const torso = sm.tiers === 3 ? centers[1] : centers[0];
    const head = centers[centers.length - 1];

    ctx.save();
    if (sm.wobble) {
      ctx.translate(sm.x, sm.y);
      ctx.rotate(sm.wobble);
      ctx.translate(-sm.x, -sm.y);
    }

    // 1. Twig Arms
    const waveAngle = sm.wavePhase > 0 ? Math.sin(performance.now() * 0.018) * 0.32 * sm.wavePhase : 0;
    ctx.save();
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';

    ctx.save();
    ctx.translate(torso.x - torso.r * 0.85, torso.y - torso.r * 0.1);
    ctx.rotate(-0.45 - waveAngle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-16, -6);
    ctx.moveTo(-11, -4);
    ctx.lineTo(-15, -11);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(torso.x + torso.r * 0.85, torso.y - torso.r * 0.1);
    ctx.rotate(0.45 + waveAngle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(16, -6);
    ctx.moveTo(11, -4);
    ctx.lineTo(15, -11);
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // 2. Snow Spheres
    for (let i = 0; i < centers.length; i++) {
      drawSnowSphere(centers[i].x, centers[i].y, centers[i].r, light, 1);
    }

    // 3. Coal Buttons
    ctx.fillStyle = '#1E293B';
    const btnCount = sm.tiers === 3 ? 3 : 2;
    for (let b = 0; b < btnCount; b++) {
      const offset = (b - (btnCount - 1) / 2) * (torso.r * 0.42);
      ctx.beginPath();
      ctx.arc(torso.x + sm.lookX * 1.5, torso.y + offset, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Cozy Knitted Scarf
    const neckY = head.y + head.r * 0.78;
    ctx.save();
    ctx.fillStyle = sm.scarfColor;
    ctx.beginPath();
    ctx.roundRect(head.x - head.r * 0.86, neckY - 3, head.r * 1.72, 6, 3);
    ctx.fill();
    const breeze = Math.sin(performance.now() * 0.004 + sm.id) * 2.2;
    ctx.beginPath();
    ctx.moveTo(head.x + head.r * 0.35, neckY + 1);
    ctx.quadraticCurveTo(head.x + head.r * 0.65 + breeze, neckY + 9, head.x + head.r * 0.45 + breeze, neckY + 15);
    ctx.lineTo(head.x + head.r * 0.12 + breeze * 0.6, neckY + 14);
    ctx.quadraticCurveTo(head.x + head.r * 0.3, neckY + 8, head.x + head.r * 0.1, neckY + 1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 5. Mouse-Tracking Face
    ctx.save();
    ctx.translate(head.x, head.y);
    ctx.rotate(sm.headTilt);

    const faceShiftX = sm.lookX * (head.r * 0.28);
    const faceShiftY = sm.lookY * (head.r * 0.2);

    ctx.fillStyle = 'rgba(251, 113, 133, 0.35)';
    ctx.beginPath();
    ctx.arc(faceShiftX - head.r * 0.44, faceShiftY + head.r * 0.14, 2.2, 0, Math.PI * 2);
    ctx.arc(faceShiftX + head.r * 0.44, faceShiftY + head.r * 0.14, 2.2, 0, Math.PI * 2);
    ctx.fill();

    const eyeSpacing = head.r * 0.34;
    const eyeY = faceShiftY - head.r * 0.16;
    const pupilOffsetX = sm.lookX * 1.2;
    const pupilOffsetY = sm.lookY * 0.9;

    [-1, 1].forEach((side) => {
      const ex = faceShiftX + side * eyeSpacing;
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(ex + pupilOffsetX * 0.55, eyeY + pupilOffsetY * 0.55 - 0.5, 0.75, 0, Math.PI * 2);
      ctx.fill();
    });

    const noseBaseX = faceShiftX;
    const noseBaseY = faceShiftY + head.r * 0.04;
    const noseTipX = noseBaseX + sm.lookX * (head.r * 0.62) + (Math.abs(sm.lookX) < 0.15 ? 4 : 0);
    const noseTipY = noseBaseY + sm.lookY * (head.r * 0.26) + 1;
    ctx.fillStyle = '#F97316';
    ctx.beginPath();
    ctx.moveTo(noseBaseX, noseBaseY - 2.1);
    ctx.lineTo(noseTipX, noseTipY);
    ctx.lineTo(noseBaseX, noseBaseY + 2.1);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#1E293B';
    for (let s = -2; s <= 2; s++) {
      const sx = faceShiftX + s * (head.r * 0.13);
      const sy = faceShiftY + head.r * 0.34 - s * s * 0.35;
      ctx.beginPath();
      ctx.arc(sx, sy, 0.95, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Top Hat / Winter Beanie (3-tier)
    if (sm.tiers === 3) {
      if (sm.hatStyle === 'tophat') {
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.roundRect(-head.r * 0.92, -head.r * 1.02, head.r * 1.84, 4, 2);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(-head.r * 0.62, -head.r * 1.78, head.r * 1.24, head.r * 0.82, 2);
        ctx.fill();
        ctx.fillStyle = sm.scarfColor;
        ctx.fillRect(-head.r * 0.62, -head.r * 1.18, head.r * 1.24, 2.8);
      } else {
        ctx.fillStyle = sm.scarfColor;
        ctx.beginPath();
        ctx.arc(0, -head.r * 0.65, head.r * 0.82, Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.roundRect(-head.r * 0.88, -head.r * 0.82, head.r * 1.76, 4.5, 2.2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, -head.r * 1.52, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
    ctx.restore();
  }

  function render() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    const light = isLightTheme();

    // 1. Snow people
    for (let i = 0; i < snowmen.length; i++) {
      drawSnowman(snowmen[i], light);
    }

    // 2. Smooth bottom snow bank (with visible carved dips!)
    drawSnowBank(light);

    // 3. Subtle snap-ring preview when holding a snowball directly on top of a stack target
    if (dragState && dragState.stackTarget) {
      const st = dragState.stackTarget;
      ctx.save();
      ctx.strokeStyle = light ? 'rgba(2, 132, 199, 0.55)' : 'rgba(0, 212, 255, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(st.snapX, st.snapY, Math.max(12, dragState.ball.r * 0.85), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Loose snowballs
    for (let i = 0; i < snowballs.length; i++) {
      const b = snowballs[i];
      if (b.dragging) {
        ctx.save();
        ctx.fillStyle = light ? 'rgba(15, 23, 42, 0.14)' : 'rgba(0, 0, 0, 0.32)';
        ctx.beginPath();
        ctx.ellipse(b.x, getBankSurfaceY(b.x) + 2, b.r * 0.85, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      drawSnowSphere(b.x, b.y, b.r, light, b.squash, b.dragging && b.r >= BIG_BALL_RADIUS);
    }

    // 5. Snow puffs
    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = light
        ? `rgba(148, 163, 184, ${(alpha * 0.82).toFixed(2)})`
        : `rgba(248, 250, 252, ${(alpha * 0.92).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function loop(now) {
    if (!active) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    update(dt);
    render();
    rafId = window.requestAnimationFrame(loop);
  }

  /* ─── Resize & Lifecycle ─── */
  function resize() {
    if (!canvasEl) return;
    width = window.innerWidth;
    height = PLAYGROUND_HEIGHT;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvasEl.width = Math.floor(width * dpr);
    canvasEl.height = Math.floor(height * dpr);
    canvasEl.style.width = `${width}px`;
    canvasEl.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (baseSnowHeights[0] === 0) {
      initSnowBank();
    }
  }

  function mount() {
    if (active) return;
    if (isReducedMotion()) return;

    active = true;
    elapsedSeconds = 0;
    snowballs = [];
    snowmen = [];
    puffs = [];
    dragState = null;

    containerEl = document.createElement('div');
    containerEl.id = 'winterSnowPlayground';
    containerEl.className = 'winter-snow-playground';
    containerEl.setAttribute('aria-hidden', 'true');

    canvasEl = document.createElement('canvas');
    canvasEl.className = 'winter-snow-canvas';
    containerEl.appendChild(canvasEl);

    ctx = canvasEl.getContext('2d');
    document.body.appendChild(containerEl);

    baseSnowHeights.fill(0);
    resize();

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: false });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    window.addEventListener('dblclick', onDoubleClick, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave, { passive: true });

    lastFrameTime = performance.now();
    rafId = window.requestAnimationFrame(loop);
  }

  function unmount() {
    if (!active) return;
    active = false;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }

    window.removeEventListener('resize', resize);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('dblclick', onDoubleClick);
    document.removeEventListener('mouseleave', onPointerLeave);
    document.body.style.cursor = '';

    if (containerEl) {
      containerEl.remove();
      containerEl = null;
    }
    canvasEl = null;
    ctx = null;
    hintEl = null;
    snowballs = [];
    snowmen = [];
    puffs = [];
    dragState = null;
  }

  window.__djdSnowPlayground = {
    mount,
    unmount,
    isActive: () => active,
    getBankHeightAtX,
    getCounts: () => ({
      snowballs: snowballs.length,
      ballRadii: snowballs.map((b) => Number(b.r.toFixed(1))),
      snowmen: snowmen.length,
      tiers: snowmen.map((s) => s.tiers),
      looks: snowmen.map((s) => ({ x: Number(s.lookX.toFixed(2)), y: Number(s.lookY.toFixed(2)) })),
    }),
  };
})();
