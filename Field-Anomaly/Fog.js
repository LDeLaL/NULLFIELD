/* ================================================================
   NULLFIELD — FIELD ANOMALY: FOG
   Low-contrast atmospheric layer + turn-based accuracy anomaly.
   ================================================================ */
(() => {
    "use strict";

    const CONFIG = Object.freeze({
        chancePerTurn: 0.012,
        minDurationTurns: 8,
        maxDurationTurns: 20,
        cooldownTurns: 10,
        hitChance: 0.35,
        titleDurationMs: 5000,
        missEffectDurationMs: 1120
    });

    const gameContainer = document.getElementById("game-container");
    const board = document.getElementById("chessboard");
    const boardViewport = document.getElementById("board-viewport");
    if (!gameContainer || !board || !boardViewport) return;

    let active = false;
    let remainingTurns = 0;
    let cooldownTurns = 0;
    let source = null;
    let atmosphere = null;
    let boardHaze = null;
    let titleImage = null;
    let titleTimer = null;
    let fogOption = null;

    const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

    function getState() {
        return window.NULLFIELD?.getState?.() || null;
    }

    function matchIsRunning() {
        const state = getState();
        return Boolean(state && state.phase === "PLAY" && !state.gameOver && !gameContainer.hidden);
    }

    function createAtmosphere() {
        if (!atmosphere?.isConnected) {
            atmosphere = document.createElement("div");
            atmosphere.className = "nf-fog-atmosphere";
            atmosphere.setAttribute("aria-hidden", "true");
            atmosphere.innerHTML = [
                '<span class="nf-fog-depth nf-fog-depth-back"></span>',
                '<span class="nf-fog-depth nf-fog-depth-front"></span>',
                '<span class="nf-fog-depth nf-fog-depth-low"></span>',
                '<span class="nf-fog-grain"></span>'
            ].join("");
            // Each depth layer gets its own slow rhythm and phase, avoiding synchronized drift.
            atmosphere.style.setProperty("--nf-fog-back-duration", `${randomInt(31, 42)}s`);
            atmosphere.style.setProperty("--nf-fog-front-duration", `${randomInt(22, 31)}s`);
            atmosphere.style.setProperty("--nf-fog-low-duration", `${randomInt(18, 25)}s`);
            atmosphere.style.setProperty("--nf-fog-grain-duration", `${randomInt(40, 52)}s`);
            atmosphere.style.setProperty("--nf-fog-back-delay", `-${randomInt(0, 16)}s`);
            atmosphere.style.setProperty("--nf-fog-front-delay", `-${randomInt(0, 12)}s`);
            atmosphere.style.setProperty("--nf-fog-low-delay", `-${randomInt(0, 9)}s`);
            document.body.appendChild(atmosphere);
        }

        if (!boardHaze?.isConnected) {
            boardHaze = document.createElement("div");
            boardHaze.className = "nf-fog-board-haze";
            boardHaze.setAttribute("aria-hidden", "true");
            boardHaze.innerHTML = [
                '<span class="nf-fog-board-cloud nf-fog-board-cloud--far"></span>',
                '<span class="nf-fog-board-cloud nf-fog-board-cloud--middle"></span>',
                '<span class="nf-fog-board-cloud nf-fog-board-cloud--near"></span>',
                '<span class="nf-fog-board-cloud nf-fog-board-cloud--wisps"></span>'
            ].join("");
            // Independent phases make each denser patch drift at a slightly different pace.
            boardHaze.style.setProperty("--nf-fog-far-duration", `${randomInt(42, 56)}s`);
            boardHaze.style.setProperty("--nf-fog-middle-duration", `${randomInt(30, 40)}s`);
            boardHaze.style.setProperty("--nf-fog-near-duration", `${randomInt(24, 32)}s`);
            boardHaze.style.setProperty("--nf-fog-wisps-duration", `${randomInt(18, 25)}s`);
            boardHaze.style.setProperty("--nf-fog-far-delay", `-${randomInt(0, 18)}s`);
            boardHaze.style.setProperty("--nf-fog-middle-delay", `-${randomInt(0, 13)}s`);
            boardHaze.style.setProperty("--nf-fog-near-delay", `-${randomInt(0, 10)}s`);
            boardHaze.style.setProperty("--nf-fog-wisps-delay", `-${randomInt(0, 8)}s`);
            boardViewport.appendChild(boardHaze);
        }

        if (!titleImage?.isConnected) {
            titleImage = document.createElement("img");
            titleImage.className = "nf-fog-title";
            titleImage.src = "sub-images/Fog.png";
            titleImage.alt = "";
            titleImage.loading = "eager";
            titleImage.decoding = "async";
            titleImage.draggable = false;
            titleImage.setAttribute("aria-hidden", "true");
            document.body.appendChild(titleImage);
        }
    }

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
            }, CONFIG.titleDurationMs);
        });
    }

    function closeFieldAnomalyMenu() {
        const menu = document.querySelector(".nf-field-anomaly-menu");
        const toggle = document.querySelector(".nf-field-anomaly-trigger");
        if (!menu || !toggle) return;
        menu.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
    }

    function createFieldAnomalyOption() {
        const menu = document.querySelector(".nf-field-anomaly-menu");
        if (!menu) return null;
        if (fogOption?.isConnected) return fogOption;

        fogOption = document.createElement("button");
        fogOption.type = "button";
        fogOption.className = "nf-field-anomaly-option nf-field-anomaly-option--fog";
        fogOption.setAttribute("role", "menuitem");
        fogOption.innerHTML = '<span class="nf-field-anomaly-option-mark" aria-hidden="true">≋</span><span class="nf-field-anomaly-option-copy"><strong>FOG</strong><small>All attacks have a 35% hit chance</small></span><span class="nf-field-anomaly-option-state" aria-hidden="true">↗</span>';
        fogOption.addEventListener("click", () => {
            if (active) stopFog("cheat-toggle", true);
            else startFog("cheat", true);
            closeFieldAnomalyMenu();
        });
        menu.appendChild(fogOption);
        return fogOption;
    }

    function refreshFieldAnomalyControl() {
        createFieldAnomalyOption();
        const control = document.querySelector(".nf-field-anomaly-control");
        if (!control || !fogOption) return;

        const state = getState();
        const cheatEnabled = Boolean(state?.cheatEnabled);
        const blackoutActive = Boolean(window.NULLFIELD_BLACKOUT?.isActive?.());
        const nullZoneActive = Boolean(window.NULLFIELD_NULL_ZONE?.isActive?.());
        control.hidden = !cheatEnabled;
        if (!cheatEnabled) closeFieldAnomalyMenu();
        control.querySelector(".nf-field-anomaly-trigger")?.classList.toggle("is-active", active || blackoutActive || nullZoneActive);

        fogOption.classList.toggle("is-active", active);
        fogOption.querySelector("strong").textContent = active ? "END FOG" : "FOG";
        fogOption.querySelector("small").textContent = active
            ? `${remainingTurns} TURN${remainingTurns === 1 ? "" : "S"} REMAINING · SELECT TO END`
            : blackoutActive || nullZoneActive
                ? `Unavailable while ${blackoutActive ? "BLACKOUT" : "NULL ZONE"} is active`
                : "Dense mist · all attacks have a 35% hit chance";
        fogOption.querySelector(".nf-field-anomaly-option-state").textContent = active ? "■" : "↗";
        fogOption.setAttribute("aria-label", active ? "End Fog" : "Start Fog");
        fogOption.disabled = !active && (state?.phase !== "PLAY" || blackoutActive || nullZoneActive);
    }

    function notifyStateChange(isActive, durationTurns = 0, reason = "") {
        window.dispatchEvent(new CustomEvent("nullfield:fogchange", {
            detail: {
                active: isActive,
                durationTurns,
                remainingTurns,
                cooldownTurns,
                source,
                reason,
                chancePerTurn: CONFIG.chancePerTurn,
                hitChance: CONFIG.hitChance
            }
        }));
    }

    function startFog(origin = "random", bypassCooldown = false) {
        if (active || !matchIsRunning()) return false;
        if (!bypassCooldown && cooldownTurns > 0) return false;
        if (window.NULLFIELD_BLACKOUT?.isActive?.() || window.NULLFIELD_NULL_ZONE?.isActive?.()) return false;

        active = true;
        source = origin;
        remainingTurns = randomInt(CONFIG.minDurationTurns, CONFIG.maxDurationTurns);
        createAtmosphere();
        atmosphere.classList.add("is-active");
        boardHaze.classList.add("is-active");
        document.body.classList.add("nf-fog-active");
        gameContainer.classList.add("nf-fog-active");
        showTitleMessage();
        notifyStateChange(true, remainingTurns, "started");
        refreshFieldAnomalyControl();
        return true;
    }

    function stopFog(reason = "duration", applyCooldown = true) {
        if (!active) return false;
        active = false;
        remainingTurns = 0;
        if (applyCooldown) cooldownTurns = CONFIG.cooldownTurns;

        document.body.classList.remove("nf-fog-active");
        gameContainer.classList.remove("nf-fog-active");
        atmosphere?.classList.remove("is-active");
        boardHaze?.classList.remove("is-active");
        hideTitleMessage();
        notifyStateChange(false, 0, reason);
        source = null;
        refreshFieldAnomalyControl();
        return true;
    }

    function resetAnomaly(shouldRoll = false) {
        if (active) stopFog("match-reset", false);
        active = false;
        remainingTurns = 0;
        cooldownTurns = 0;
        source = null;
        document.body.classList.remove("nf-fog-active");
        gameContainer.classList.remove("nf-fog-active");
        atmosphere?.classList.remove("is-active");
        boardHaze?.classList.remove("is-active");
        hideTitleMessage();
        refreshFieldAnomalyControl();
        if (shouldRoll) {
            window.setTimeout(() => {
                if (matchIsRunning()) checkForRandomFog();
            }, 0);
        }
    }

    function checkForRandomFog() {
        if (active || !matchIsRunning() || cooldownTurns > 0) return false;
        if (window.NULLFIELD_BLACKOUT?.isActive?.() || window.NULLFIELD_NULL_ZONE?.isActive?.()) return false;
        if (Math.random() < CONFIG.chancePerTurn) return startFog("random");
        return false;
    }

    function handleTurnChange(event) {
        const manual = Boolean(event.detail?.manual);
        if (active) {
            remainingTurns -= 1;
            if (remainingTurns <= 0) stopFog("duration", true);
            else refreshFieldAnomalyControl();
            return;
        }

        if (cooldownTurns > 0) {
            cooldownTurns -= 1;
            refreshFieldAnomalyControl();
            if (cooldownTurns > 0 || manual) return;
        }
        if (!manual) checkForRandomFog();
    }

    function showMissEffect(target) {
        if (!active || !target) return;
        const square = board.querySelector(
            `.board-square[data-row="${Number(target.row)}"][data-col="${Number(target.col)}"]`
        );
        if (!square) return;

        // Keep overlapping AoE misses readable without allowing effect nodes to accumulate.
        const existing = square.querySelectorAll(":scope > .nf-fog-miss-effect");
        if (existing.length >= 2) existing[0].remove();

        const effect = document.createElement("span");
        effect.className = "nf-fog-miss-effect";
        effect.setAttribute("aria-hidden", "true");
        effect.innerHTML = [
            '<span class="nf-fog-miss-ring nf-fog-miss-ring--outer"></span>',
            '<span class="nf-fog-miss-ring nf-fog-miss-ring--inner"></span>',
            '<span class="nf-fog-miss-cross"></span>',
            '<span class="nf-fog-miss-label">MISS</span>',
            '<span class="nf-fog-miss-wisp nf-fog-miss-wisp--one"></span>',
            '<span class="nf-fog-miss-wisp nf-fog-miss-wisp--two"></span>'
        ].join("");
        square.appendChild(effect);
        window.setTimeout(() => {
            if (effect.isConnected) effect.remove();
        }, CONFIG.missEffectDurationMs);
    }

    function rollAttack(attacker, target, damage = 0, attackName = "ATTACK") {
        if (!active) return true;
        const hit = Math.random() < CONFIG.hitChance;
        if (!hit) {
            showMissEffect(target);
            window.dispatchEvent(new CustomEvent("nullfield:fogmiss", {
                detail: {
                    attacker: attacker ? { id: attacker.id, name: attacker.name, team: attacker.team } : null,
                    target: target ? { id: target.id, name: target.name, team: target.team, coordinate: target.coordinate } : null,
                    damage: Number(damage) || 0,
                    attackName
                }
            }));
        }
        return hit;
    }

    createAtmosphere();
    createFieldAnomalyOption();
    refreshFieldAnomalyControl();

    document.addEventListener("click", event => {
        const control = document.querySelector(".nf-field-anomaly-control");
        if (control && !control.contains(event.target)) closeFieldAnomalyMenu();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") closeFieldAnomalyMenu();
    });

    window.addEventListener("nullfield:turnchange", handleTurnChange);
    window.addEventListener("nullfield:cheatchange", refreshFieldAnomalyControl);
    window.addEventListener("nullfield:blackoutchange", refreshFieldAnomalyControl);
    window.addEventListener("nullfield:nullzonechange", refreshFieldAnomalyControl);
    window.addEventListener("nullfield:gameover", () => {
        if (active) stopFog("game-over", false);
    });
    window.addEventListener("nullfield:reset", () => resetAnomaly(false));
    window.addEventListener("nullfield:loaded", () => resetAnomaly(false));
    document.addEventListener("nullfield:menu-new-game", () => resetAnomaly(true));
    document.addEventListener("nullfield:menu-continue", () => resetAnomaly(false));
    document.addEventListener("nullfield:menu-return", () => resetAnomaly(false));

    window.NULLFIELD_FOG = Object.freeze({
        isActive: () => active,
        getState: () => ({
            active,
            remainingTurns,
            cooldownTurns,
            source,
            chancePerTurn: CONFIG.chancePerTurn,
            hitChance: CONFIG.hitChance
        }),
        rollAttack,
        start: () => startFog("cheat-api", true),
        stop: () => stopFog("manual-api", true),
        toggle: () => active ? stopFog("manual-api", true) : startFog("cheat-api", true)
    });
})();
