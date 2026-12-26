/* ================================================================
   NULLFIELD — FIELD ANOMALY: BLACKOUT
   Turn-based anomaly controller + lightweight screen and tile effects.
   ================================================================ */
(() => {
    "use strict";

    const CONFIG = Object.freeze({
        chancePerTurn: 0.055,
        minDurationTurns: 2,
        maxDurationTurns: 10,
        cooldownTurns: 10,
        tilePulseMinMs: 105,
        tilePulseMaxMs: 205,
        tileFlashMinMs: 45,
        tileFlashMaxMs: 135,
        normalFlashCount: [2, 7],
        lowFlashCount: [2, 4],
        criticalFlashCount: [1, 3]
    });

    const gameContainer = document.getElementById("game-container");
    const board = document.getElementById("chessboard");
    if (!gameContainer || !board) return;

    let active = false;
    let remainingTurns = 0;
    let cooldownTurns = 0;
    let source = null;
    let tileTimer = null;
    let tileSquares = [];
    const flashingSquares = new Map();
    let overlay = null;
    let titleImage = null;
    let titleTimer = null;
    let cheatButton = null;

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
        if (overlay?.isConnected) return overlay;
        overlay = document.createElement("div");
        overlay.className = "nf-blackout-overlay";
        overlay.setAttribute("aria-hidden", "true");

        const scanlines = document.createElement("span");
        scanlines.className = "nf-blackout-scanlines";
        titleImage = document.createElement("img");
        titleImage.className = "nf-blackout-title";
        titleImage.src = "sub-images/Blackout.png";
        titleImage.alt = "";
        titleImage.loading = "lazy";
        titleImage.decoding = "async";
        titleImage.draggable = false;
        titleImage.setAttribute("aria-hidden", "true");
        overlay.append(scanlines, titleImage);
        gameContainer.appendChild(overlay);
        return overlay;
    }

    // Show the Blackout wordmark as a brief top-of-screen notification.
    // The darkness remains active after the wordmark fades away.
    function hideTitleMessage() {
        if (titleTimer !== null) {
            window.clearTimeout(titleTimer);
            titleTimer = null;
        }
        titleImage?.classList.remove("is-visible");
    }

    function showTitleMessage() {
        if (!titleImage) return;
        hideTitleMessage();
        window.requestAnimationFrame(() => {
            if (!active || !titleImage?.isConnected) return;
            titleImage.classList.add("is-visible");
            titleTimer = window.setTimeout(() => {
                titleImage?.classList.remove("is-visible");
                titleTimer = null;
            }, 5000);
        });
    }

    function createCheatButton() {
        if (cheatButton?.isConnected) return cheatButton;
        cheatButton = document.createElement("button");
        cheatButton.type = "button";
        cheatButton.className = "nf-blackout-cheat-button";
        cheatButton.textContent = "BLACKOUT";
        cheatButton.title = "Force Blackout. Press again to end it.";
        cheatButton.setAttribute("aria-label", "Force Blackout");
        cheatButton.addEventListener("click", () => {
            const state = getState();
            if (!state?.cheatEnabled || state.phase !== "PLAY") return;
            if (active) stopBlackout("cheat-toggle", true);
            else startBlackout("cheat", true);
        });
        document.body.appendChild(cheatButton);
        return cheatButton;
    }

    function refreshCheatButton() {
        createCheatButton();
        const cheatEnabled = Boolean(getState()?.cheatEnabled);
        cheatButton.hidden = !cheatEnabled;
        cheatButton.classList.toggle("is-active", active);
        cheatButton.textContent = active ? "END BLACKOUT" : "BLACKOUT";
        cheatButton.setAttribute("aria-pressed", String(active));
        cheatButton.setAttribute("aria-label", active ? "End Blackout" : "Force Blackout");
        cheatButton.title = active
            ? "End Blackout immediately. The 10-turn anomaly cooldown will begin."
            : "Force Blackout for a random 2–10 turns. Press again to end it.";
    }

    function notifyStateChange(isActive, durationTurns = 0, reason = "") {
        window.dispatchEvent(new CustomEvent("nullfield:blackoutchange", {
            detail: { active: isActive, durationTurns, remainingTurns, cooldownTurns, source, reason }
        }));
    }

    function removeTileFlashes() {
        if (tileTimer !== null) {
            window.clearTimeout(tileTimer);
            tileTimer = null;
        }
        flashingSquares.forEach((_expiresAt, square) => square.classList.remove("nf-blackout-tile-flash"));
        flashingSquares.clear();
        tileSquares = [];
    }

    function tileFlashLoop() {
        if (!active) return;
        const now = performance.now();
        flashingSquares.forEach((expiresAt, square) => {
            if (!square.isConnected || expiresAt <= now) {
                square.classList.remove("nf-blackout-tile-flash");
                flashingSquares.delete(square);
            }
        });

        const root = document.documentElement;
        const critical = root.classList.contains("nf-critical-performance");
        const low = critical || root.classList.contains("nf-low-performance");
        const countRange = critical ? CONFIG.criticalFlashCount : low ? CONFIG.lowFlashCount : CONFIG.normalFlashCount;
        const eventChance = critical ? 0.62 : low ? 0.72 : 0.86;

        if (tileSquares.length && Math.random() < eventChance) {
            const count = Math.min(randomInt(countRange[0], countRange[1]), tileSquares.length);
            const selected = new Set();
            let attempts = 0;
            while (selected.size < count && attempts < count * 5) {
                selected.add(tileSquares[randomInt(0, tileSquares.length - 1)]);
                attempts += 1;
            }
            selected.forEach(square => {
                square.classList.add("nf-blackout-tile-flash");
                flashingSquares.set(square, now + randomBetween(CONFIG.tileFlashMinMs, CONFIG.tileFlashMaxMs));
            });
        }

        tileTimer = window.setTimeout(tileFlashLoop, randomInt(
            critical ? 175 : CONFIG.tilePulseMinMs,
            critical ? 260 : low ? 230 : CONFIG.tilePulseMaxMs
        ));
    }

    function startTileFlashes() {
        removeTileFlashes();
        tileSquares = Array.from(board.querySelectorAll(".board-square"));
        if (tileSquares.length) tileFlashLoop();
    }

    function startBlackout(origin = "random", bypassCooldown = false) {
        if (active || !matchIsRunning()) return false;
        if (!bypassCooldown && cooldownTurns > 0) return false;

        active = true;
        source = origin;
        remainingTurns = randomInt(CONFIG.minDurationTurns, CONFIG.maxDurationTurns);
        createOverlay().classList.add("is-active");
        showTitleMessage();
        document.body.classList.add("nf-blackout-active");
        gameContainer.classList.add("nf-blackout-active");
        window.NULLFIELD_FIELD_EFFECTS?.setBlackoutActive?.(true);
        startTileFlashes();
        notifyStateChange(true, remainingTurns, "started");
        refreshCheatButton();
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
        hideTitleMessage();
        removeTileFlashes();
        window.NULLFIELD_FIELD_EFFECTS?.setBlackoutActive?.(false);
        notifyStateChange(false, 0, reason);
        source = null;
        refreshCheatButton();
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
        hideTitleMessage();
        removeTileFlashes();
        window.NULLFIELD_FIELD_EFFECTS?.setBlackoutActive?.(false);
        refreshCheatButton();
        if (shouldRoll) {
            window.setTimeout(() => {
                if (matchIsRunning()) checkForRandomBlackout();
            }, 80);
        }
    }

    function checkForRandomBlackout() {
        if (active || !matchIsRunning() || cooldownTurns > 0) return false;
        if (Math.random() < CONFIG.chancePerTurn) return startBlackout("random");
        return false;
    }

    function handleTurnChange(event) {
        const manual = Boolean(event.detail?.manual);
        if (active) {
            remainingTurns -= 1;
            if (remainingTurns <= 0) stopBlackout("duration", true);
            return;
        }
        if (cooldownTurns > 0) {
            cooldownTurns -= 1;
            refreshCheatButton();
            // The turn-change that reduces the counter to zero is the first
            // eligible roll: exactly ten complete turns were protected.
            if (cooldownTurns > 0 || manual) return;
        }
        // Manual team selection in CHEAT counts toward active duration/cooldown,
        // but never triggers a random roll by itself.
        if (!manual) checkForRandomBlackout();
    }

    createOverlay();
    createCheatButton();
    refreshCheatButton();

    window.addEventListener("nullfield:turnchange", handleTurnChange);
    window.addEventListener("nullfield:cheatchange", refreshCheatButton);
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
