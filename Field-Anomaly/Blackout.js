/* ================================================================
   NULLFIELD — FIELD ANOMALY: BLACKOUT
   Turn-based anomaly controller + layered vignette and tile pulses.
   ================================================================ */
(() => {
    "use strict";

    const CONFIG = Object.freeze({
        chancePerTurn: 0.055,
        minDurationTurns: 2,
        maxDurationTurns: 10,
        cooldownTurns: 10,
        // Almost twice the previous pulse rate, with staggered fades for a
        // less mechanical, more organic blackout flicker.
        tilePulseMinMs: 52,
        tilePulseMaxMs: 105,
        tileFlashMinMs: 75,
        tileFlashMaxMs: 160,
        normalFlashCount: [3, 9],
        lowFlashCount: [2, 6],
        criticalFlashCount: [1, 4]
    });

    const gameContainer = document.getElementById("game-container");
    const board = document.getElementById("chessboard");
    const topBarTools = document.getElementById("top-bar-tools");
    const cheatToggleButton = document.getElementById("cheat-toggle-button");
    if (!gameContainer || !board) return;

    let active = false;
    let remainingTurns = 0;
    let cooldownTurns = 0;
    let source = null;
    let tileTimer = null;
    let tileSquares = [];
    const flashingSquares = new Map();
    const shadedSquares = new Set();
    let overlay = null;
    let uiVignette = null;
    let titleImage = null;
    let titleTimer = null;
    let fieldAnomalyControl = null;
    let fieldAnomalyToggle = null;
    let fieldAnomalyMenu = null;
    let blackoutOption = null;

    const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const randomBetween = (min, max) => min + Math.random() * (max - min);

    function getState() {
        return window.NULLFIELD?.getState?.() || null;
    }

    function matchIsRunning() {
        const state = getState();
        return Boolean(state && state.phase === "PLAY" && !state.gameOver && !gameContainer.hidden);
    }

    function createOverlay() {
        if (!overlay?.isConnected) {
            overlay = document.createElement("div");
            overlay.className = "nf-blackout-overlay";
            overlay.setAttribute("aria-hidden", "true");

            const scanlines = document.createElement("span");
            scanlines.className = "nf-blackout-scanlines";
            scanlines.setAttribute("aria-hidden", "true");
            overlay.appendChild(scanlines);
            gameContainer.appendChild(overlay);
        }

        // Full-viewport vignette is attached to BODY, not the game container,
        // so it darkens the board, side panels, top bar, and surrounding UI.
        // It stays pointer-transparent and below the Blackout title graphic.
        if (!uiVignette?.isConnected) {
            uiVignette = document.createElement("div");
            uiVignette.className = "nf-blackout-ui-vignette";
            uiVignette.setAttribute("aria-hidden", "true");
            document.body.appendChild(uiVignette);
        }

        // Keep the wordmark in its own top layer so it remains crisp above
        // both the board darkness and the subtle UI-wide vignette.
        if (!titleImage?.isConnected) {
            titleImage = document.createElement("img");
            titleImage.className = "nf-blackout-title";
            titleImage.src = "sub-images/Blackout.png";
            titleImage.alt = "";
            titleImage.loading = "eager";
            titleImage.decoding = "async";
            titleImage.draggable = false;
            titleImage.setAttribute("aria-hidden", "true");
            document.body.appendChild(titleImage);
        }
        return overlay;
    }

    function hideTitleMessage() {
        if (titleTimer !== null) {
            window.clearTimeout(titleTimer);
            titleTimer = null;
        }
        titleImage?.classList.remove("is-visible");
        // Return to the normal (still dark) full-screen vignette after the
        // announcement disappears. The stronger level is only for the title.
        uiVignette?.classList.remove("has-title");
    }

    function showTitleMessage() {
        if (!titleImage) return;
        hideTitleMessage();
        window.requestAnimationFrame(() => {
            if (!active || !titleImage?.isConnected) return;
            // Deepen the full-screen vignette while the title is on screen.
            uiVignette?.classList.add("has-title");
            titleImage.classList.add("is-visible");
            titleTimer = window.setTimeout(() => {
                titleImage?.classList.remove("is-visible");
                uiVignette?.classList.remove("has-title");
                titleTimer = null;
            }, 5000);
        });
    }

    function closeFieldAnomalyMenu() {
        if (!fieldAnomalyMenu || !fieldAnomalyToggle) return;
        fieldAnomalyMenu.hidden = true;
        fieldAnomalyToggle.setAttribute("aria-expanded", "false");
    }

    function createFieldAnomalyControl() {
        if (fieldAnomalyControl?.isConnected) return fieldAnomalyControl;
        if (!topBarTools) return null;

        fieldAnomalyControl = document.createElement("div");
        fieldAnomalyControl.className = "nf-field-anomaly-control";
        fieldAnomalyControl.hidden = true;

        fieldAnomalyToggle = document.createElement("button");
        fieldAnomalyToggle.type = "button";
        fieldAnomalyToggle.className = "nf-field-anomaly-trigger";
        fieldAnomalyToggle.innerHTML = '<span>FIELD ANOMALY</span><span class="nf-field-anomaly-chevron" aria-hidden="true">⌄</span>';
        fieldAnomalyToggle.setAttribute("aria-haspopup", "true");
        fieldAnomalyToggle.setAttribute("aria-expanded", "false");
        fieldAnomalyToggle.addEventListener("click", event => {
            event.stopPropagation();
            const willOpen = fieldAnomalyMenu?.hidden !== false;
            fieldAnomalyMenu.hidden = !willOpen;
            fieldAnomalyToggle.setAttribute("aria-expanded", String(willOpen));
        });

        fieldAnomalyMenu = document.createElement("div");
        fieldAnomalyMenu.className = "nf-field-anomaly-menu";
        fieldAnomalyMenu.hidden = true;
        fieldAnomalyMenu.setAttribute("role", "menu");
        fieldAnomalyMenu.setAttribute("aria-label", "Field Anomaly selection");

        blackoutOption = document.createElement("button");
        blackoutOption.type = "button";
        blackoutOption.className = "nf-field-anomaly-option";
        blackoutOption.setAttribute("role", "menuitem");
        blackoutOption.innerHTML = '<span class="nf-field-anomaly-option-mark" aria-hidden="true">◈</span><span class="nf-field-anomaly-option-copy"><strong>BLACKOUT</strong><small>Darken the field and restrict movement</small></span><span class="nf-field-anomaly-option-state" aria-hidden="true">↗</span>';
        blackoutOption.addEventListener("click", () => {
            if (active) stopBlackout("cheat-toggle", true);
            else startBlackout("cheat", true);
            closeFieldAnomalyMenu();
        });

        fieldAnomalyMenu.appendChild(blackoutOption);
        fieldAnomalyControl.append(fieldAnomalyToggle, fieldAnomalyMenu);
        if (cheatToggleButton?.parentElement === topBarTools) {
            cheatToggleButton.insertAdjacentElement("afterend", fieldAnomalyControl);
        } else {
            topBarTools.appendChild(fieldAnomalyControl);
        }
        return fieldAnomalyControl;
    }

    function refreshFieldAnomalyControl() {
        createFieldAnomalyControl();
        if (!fieldAnomalyControl) return;
        const cheatEnabled = Boolean(getState()?.cheatEnabled);
        fieldAnomalyControl.hidden = !cheatEnabled;
        if (!cheatEnabled) closeFieldAnomalyMenu();
        if (blackoutOption) {
            const fogActive = Boolean(window.NULLFIELD_FOG?.isActive?.());
            const nullZoneActive = Boolean(window.NULLFIELD_NULL_ZONE?.isActive?.());
            blackoutOption.classList.toggle("is-active", active);
            blackoutOption.querySelector("strong").textContent = active ? "END BLACKOUT" : "BLACKOUT";
            blackoutOption.querySelector("small").textContent = active
                ? `${remainingTurns} TURN${remainingTurns === 1 ? "" : "S"} REMAINING · SELECT TO END`
                : fogActive || nullZoneActive
                    ? `Unavailable while ${fogActive ? "FOG" : "NULL ZONE"} is active`
                    : "Darken the field and restrict movement";
            blackoutOption.querySelector(".nf-field-anomaly-option-state").textContent = active ? "■" : "↗";
            blackoutOption.setAttribute("aria-label", active ? "End Blackout" : "Start Blackout");
            blackoutOption.disabled = !active && (getState()?.phase !== "PLAY" || fogActive || nullZoneActive);
        }
        fieldAnomalyToggle?.classList.toggle("is-active", active || Boolean(window.NULLFIELD_FOG?.isActive?.()) || Boolean(window.NULLFIELD_NULL_ZONE?.isActive?.()));
    }

    function notifyStateChange(isActive, durationTurns = 0, reason = "") {
        window.dispatchEvent(new CustomEvent("nullfield:blackoutchange", {
            detail: { active: isActive, durationTurns, remainingTurns, cooldownTurns, source, reason }
        }));
    }

    function createBoardShade(square) {
        let shade = square.querySelector(":scope > .nf-blackout-shade");
        if (shade) return shade;
        shade = document.createElement("span");
        shade.className = "nf-blackout-shade";
        shade.setAttribute("aria-hidden", "true");
        const row = Number(square.dataset.row);
        const col = Number(square.dataset.col);
        const center = 9.5;
        const normalizedRadius = Math.min(1, Math.hypot(row - center, col - center) / Math.hypot(center, center));
        // Keep the centre playable while making the outer field nearly black.
        const shadeAlpha = 0.34 + Math.pow(normalizedRadius, 1.62) * 0.59;
        shade.style.setProperty("--nf-blackout-shade-alpha", shadeAlpha.toFixed(3));
        square.appendChild(shade);
        shadedSquares.add(square);
        return shade;
    }

    function removeBoardShades() {
        shadedSquares.forEach(square => {
            square.querySelector(":scope > .nf-blackout-shade")?.remove();
            square.classList.remove("nf-blackout-tile-flash");
        });
        shadedSquares.clear();
    }

    function removeTileFlashes() {
        if (tileTimer !== null) {
            window.clearTimeout(tileTimer);
            tileTimer = null;
        }
        flashingSquares.forEach((_expiresAt, square) => {
            square.classList.remove("nf-blackout-tile-flash");
            square.querySelector(":scope > .nf-blackout-shade")?.classList.remove("is-flashing");
        });
        flashingSquares.clear();
        tileSquares = [];
        removeBoardShades();
    }

    function tileFlashLoop() {
        if (!active) return;
        const now = performance.now();
        flashingSquares.forEach((expiresAt, square) => {
            if (!square.isConnected || expiresAt <= now) {
                square.classList.remove("nf-blackout-tile-flash");
                const shade = square.querySelector(":scope > .nf-blackout-shade");
                if (shade) {
                    shade.style.transitionDuration = `${randomInt(125, 205)}ms`;
                    shade.classList.remove("is-flashing");
                }
                flashingSquares.delete(square);
            }
        });

        const root = document.documentElement;
        const critical = root.classList.contains("nf-critical-performance");
        const low = critical || root.classList.contains("nf-low-performance");
        const countRange = critical ? CONFIG.criticalFlashCount : low ? CONFIG.lowFlashCount : CONFIG.normalFlashCount;
        const eventChance = critical ? 0.74 : low ? 0.82 : 0.92;

        if (tileSquares.length && Math.random() < eventChance) {
            const count = Math.min(randomInt(countRange[0], countRange[1]), tileSquares.length);
            const selected = new Set();
            let attempts = 0;
            while (selected.size < count && attempts < count * 5) {
                selected.add(tileSquares[randomInt(0, tileSquares.length - 1)]);
                attempts += 1;
            }
            selected.forEach(square => {
                const shade = createBoardShade(square);
                square.classList.add("nf-blackout-tile-flash");
                shade.style.transitionDuration = `${randomInt(75, 135)}ms`;
                shade.classList.add("is-flashing");
                flashingSquares.set(square, now + randomBetween(CONFIG.tileFlashMinMs, CONFIG.tileFlashMaxMs));
            });
        }

        const minDelay = critical ? 112 : low ? 78 : CONFIG.tilePulseMinMs;
        const maxDelay = critical ? 185 : low ? 142 : CONFIG.tilePulseMaxMs;
        tileTimer = window.setTimeout(tileFlashLoop, randomInt(minDelay, maxDelay));
    }

    function startTileFlashes() {
        removeTileFlashes();
        tileSquares = Array.from(board.querySelectorAll(".board-square"));
        tileSquares.forEach(createBoardShade);
        if (tileSquares.length) tileFlashLoop();
    }

    function startBlackout(origin = "random", bypassCooldown = false) {
        if (active || !matchIsRunning()) return false;
        if (!bypassCooldown && cooldownTurns > 0) return false;
        if (window.NULLFIELD_FOG?.isActive?.() || window.NULLFIELD_NULL_ZONE?.isActive?.()) return false;

        active = true;
        source = origin;
        remainingTurns = randomInt(CONFIG.minDurationTurns, CONFIG.maxDurationTurns);
        createOverlay().classList.add("is-active");
        uiVignette?.classList.add("is-active");
        showTitleMessage();
        document.body.classList.add("nf-blackout-active");
        gameContainer.classList.add("nf-blackout-active");
        window.NULLFIELD_FIELD_EFFECTS?.setBlackoutActive?.(true);
        startTileFlashes();
        notifyStateChange(true, remainingTurns, "started");
        refreshFieldAnomalyControl();
        return true;
    }

    function stopBlackout(reason = "duration", applyCooldown = true) {
        if (!active) return false;
        active = false;
        remainingTurns = 0;
        if (applyCooldown) cooldownTurns = CONFIG.cooldownTurns;
        document.body.classList.remove("nf-blackout-active");
        gameContainer.classList.remove("nf-blackout-active");
        overlay?.classList.remove("is-active");
        uiVignette?.classList.remove("is-active");
        hideTitleMessage();
        removeTileFlashes();
        window.NULLFIELD_FIELD_EFFECTS?.setBlackoutActive?.(false);
        notifyStateChange(false, 0, reason);
        source = null;
        refreshFieldAnomalyControl();
        return true;
    }

    function resetAnomaly(shouldRoll = false) {
        if (active) stopBlackout("match-reset", false);
        active = false;
        remainingTurns = 0;
        cooldownTurns = 0;
        source = null;
        document.body.classList.remove("nf-blackout-active");
        gameContainer.classList.remove("nf-blackout-active");
        overlay?.classList.remove("is-active");
        uiVignette?.classList.remove("is-active");
        hideTitleMessage();
        removeTileFlashes();
        window.NULLFIELD_FIELD_EFFECTS?.setBlackoutActive?.(false);
        refreshFieldAnomalyControl();
        if (shouldRoll) {
            window.setTimeout(() => {
                if (matchIsRunning()) checkForRandomBlackout();
            }, 80);
        }
    }

    function checkForRandomBlackout() {
        if (active || !matchIsRunning() || cooldownTurns > 0) return false;
        if (window.NULLFIELD_FOG?.isActive?.() || window.NULLFIELD_NULL_ZONE?.isActive?.()) return false;
        if (Math.random() < CONFIG.chancePerTurn) return startBlackout("random");
        return false;
    }

    function handleTurnChange(event) {
        const manual = Boolean(event.detail?.manual);
        if (active) {
            remainingTurns -= 1;
            if (remainingTurns <= 0) stopBlackout("duration", true);
            else refreshFieldAnomalyControl();
            return;
        }
        if (cooldownTurns > 0) {
            cooldownTurns -= 1;
            refreshFieldAnomalyControl();
            // The turn-change that reduces the counter to zero is the first
            // eligible roll: exactly ten complete turns were protected.
            if (cooldownTurns > 0 || manual) return;
        }
        // Manual team selection in CHEAT counts toward cooldown, but never
        // triggers a random anomaly roll by itself.
        if (!manual) checkForRandomBlackout();
    }

    createOverlay();
    createFieldAnomalyControl();
    refreshFieldAnomalyControl();

    document.addEventListener("click", event => {
        if (fieldAnomalyControl && !fieldAnomalyControl.contains(event.target)) closeFieldAnomalyMenu();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") closeFieldAnomalyMenu();
    });

    window.addEventListener("nullfield:turnchange", handleTurnChange);
    window.addEventListener("nullfield:cheatchange", refreshFieldAnomalyControl);
    window.addEventListener("nullfield:fogchange", refreshFieldAnomalyControl);
    window.addEventListener("nullfield:nullzonechange", refreshFieldAnomalyControl);
    window.addEventListener("nullfield:gameover", () => {
        if (active) stopBlackout("game-over", false);
    });
    window.addEventListener("nullfield:reset", () => resetAnomaly(false));
    window.addEventListener("nullfield:loaded", () => resetAnomaly(false));
    document.addEventListener("nullfield:menu-new-game", () => resetAnomaly(true));
    document.addEventListener("nullfield:menu-continue", () => resetAnomaly(false));
    document.addEventListener("nullfield:menu-return", () => resetAnomaly(false));

    window.NULLFIELD_BLACKOUT = Object.freeze({
        isActive: () => active,
        getState: () => ({ active, remainingTurns, cooldownTurns, source, chancePerTurn: CONFIG.chancePerTurn }),
        start: () => startBlackout("cheat-api", true),
        stop: () => stopBlackout("manual-api", true),
        toggle: () => active ? stopBlackout("manual-api", true) : startBlackout("cheat-api", true)
    });
})();
