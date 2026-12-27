/* ================================================================
   NULLFIELD — FIELD ANOMALY: NULL ZONE
   A fixed, diamond-shaped dead zone filled with monochrome data noise.
   ================================================================ */
(() => {
    "use strict";

    const CONFIG = Object.freeze({
        chancePerTurn: 0.008,
        minDurationTurns: 5,
        maxDurationTurns: 12,
        radius: 4,
        titleDurationMs: 5000
    });

    const BOARD_SIZE = 20;
    const gameContainer = document.getElementById("game-container");
    const board = document.getElementById("chessboard");
    const boardViewport = document.getElementById("board-viewport");
    if (!gameContainer || !board || !boardViewport) return;

    let active = false;
    let remainingTurns = 0;
    let source = null;
    let center = null;
    let titleImage = null;
    let titleTimer = null;
    let screenGlitch = null;
    let boardFrame = null;
    let nullZoneOption = null;

    const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

    function getState() {
        return window.NULLFIELD?.getState?.() || null;
    }

    function matchIsRunning() {
        const state = getState();
        return Boolean(state && state.phase === "PLAY" && !state.gameOver && !gameContainer.hidden);
    }

    function getZoneCells(origin = center) {
        if (!origin) return [];
        const cells = [];
        for (let rowOffset = -CONFIG.radius; rowOffset <= CONFIG.radius; rowOffset += 1) {
            const horizontalReach = CONFIG.radius - Math.abs(rowOffset);
            for (let colOffset = -horizontalReach; colOffset <= horizontalReach; colOffset += 1) {
                const row = origin.row + rowOffset;
                const col = origin.col + colOffset;
                if (row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE) {
                    cells.push({ row, col, distance: Math.abs(rowOffset) + Math.abs(colOffset) });
                }
            }
        }
        return cells;
    }

    function contains(row, col) {
        if (!active || !center || !Number.isInteger(row) || !Number.isInteger(col)) return false;
        return Math.abs(row - center.row) + Math.abs(col - center.col) <= CONFIG.radius;
    }

    function createVisualLayers() {
        if (!screenGlitch?.isConnected) {
            screenGlitch = document.createElement("div");
            screenGlitch.className = "nf-null-zone-screen-glitch";
            screenGlitch.setAttribute("aria-hidden", "true");
            screenGlitch.innerHTML = [
                '<span class="nf-null-zone-screen-edge nf-null-zone-screen-edge--top"></span>',
                '<span class="nf-null-zone-screen-edge nf-null-zone-screen-edge--right"></span>',
                '<span class="nf-null-zone-screen-edge nf-null-zone-screen-edge--bottom"></span>',
                '<span class="nf-null-zone-screen-edge nf-null-zone-screen-edge--left"></span>',
                '<span class="nf-null-zone-screen-tear"></span>',
                '<span class="nf-null-zone-screen-grain"></span>'
            ].join("");
            document.body.appendChild(screenGlitch);
        }

        if (!boardFrame?.isConnected) {
            boardFrame = document.createElement("div");
            boardFrame.className = "nf-null-zone-board-frame";
            boardFrame.setAttribute("aria-hidden", "true");
            boardFrame.innerHTML = [
                '<span class="nf-null-zone-frame-corner nf-null-zone-frame-corner--tl"></span>',
                '<span class="nf-null-zone-frame-corner nf-null-zone-frame-corner--tr"></span>',
                '<span class="nf-null-zone-frame-corner nf-null-zone-frame-corner--bl"></span>',
                '<span class="nf-null-zone-frame-corner nf-null-zone-frame-corner--br"></span>',
                '<span class="nf-null-zone-frame-tear"></span>'
            ].join("");
            // An absolutely positioned child is out of grid flow, so it does
            // not add a 401st grid item or disturb the 20 × 20 board layout.
            board.appendChild(boardFrame);
        }

        if (!titleImage?.isConnected) {
            titleImage = document.createElement("img");
            titleImage.className = "nf-null-zone-title";
            titleImage.src = "sub-images/NULL-ZONE.png";
            titleImage.alt = "";
            titleImage.loading = "eager";
            titleImage.decoding = "async";
            titleImage.draggable = false;
            titleImage.setAttribute("aria-hidden", "true");
            document.body.appendChild(titleImage);
        }
    }

    function applyZoneTiles() {
        const cells = getZoneCells();
        const fragment = document.createDocumentFragment();
        const squareByKey = new Map(
            Array.from(board.querySelectorAll(".board-square"), square => [
                `${Number(square.dataset.row)},${Number(square.dataset.col)}`,
                square
            ])
        );

        for (const cell of cells) {
            const square = squareByKey.get(`${cell.row},${cell.col}`);
            if (!square) continue;

            square.classList.add("nf-null-zone-tile");
            square.style.setProperty("--nf-nz-depth", (1 - cell.distance * 0.052).toFixed(3));
            square.style.setProperty("--nf-nz-phase", `${randomInt(-900, 900)}ms`);
            let texture = square.querySelector(":scope > .nf-null-zone-cell-shade");
            if (!texture) {
                texture = document.createElement("span");
                texture.className = "nf-null-zone-cell-shade";
                texture.setAttribute("aria-hidden", "true");
                texture.innerHTML = [
                    '<span class="nf-null-zone-cell-scan"></span>',
                    '<span class="nf-null-zone-cell-tear"></span>',
                    '<span class="nf-null-zone-cell-noise"></span>'
                ].join("");
                square.appendChild(texture);
            }
            if (cell.distance === 0) square.classList.add("nf-null-zone-core");
        }

        // Keep the frame attached to the board even if the board is rebuilt.
        if (boardFrame && boardFrame.parentElement !== board) fragment.appendChild(boardFrame);
        if (fragment.childNodes.length) board.appendChild(fragment);
        board.classList.add("nf-null-zone-board-active");
    }

    function clearZoneTiles() {
        board.querySelectorAll(".board-square.nf-null-zone-tile").forEach(square => {
            square.classList.remove("nf-null-zone-tile", "nf-null-zone-core");
            square.style.removeProperty("--nf-nz-depth");
            square.style.removeProperty("--nf-nz-phase");
            square.querySelector(":scope > .nf-null-zone-cell-shade")?.remove();
        });
        board.classList.remove("nf-null-zone-board-active");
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
        if (nullZoneOption?.isConnected) return nullZoneOption;

        nullZoneOption = document.createElement("button");
        nullZoneOption.type = "button";
        nullZoneOption.className = "nf-field-anomaly-option nf-field-anomaly-option--null-zone";
        nullZoneOption.setAttribute("role", "menuitem");
        nullZoneOption.innerHTML = '<span class="nf-field-anomaly-option-mark" aria-hidden="true">⌗</span><span class="nf-field-anomaly-option-copy"><strong>NULL ZONE</strong><small>Seal a random 41-tile region</small></span><span class="nf-field-anomaly-option-state" aria-hidden="true">↗</span>';
        nullZoneOption.addEventListener("click", () => {
            if (active) stopNullZone("cheat-toggle");
            else startNullZone("cheat");
            closeFieldAnomalyMenu();
        });
        menu.appendChild(nullZoneOption);
        return nullZoneOption;
    }

    function refreshFieldAnomalyControl() {
        createFieldAnomalyOption();
        const control = document.querySelector(".nf-field-anomaly-control");
        if (!control || !nullZoneOption) return;

        const state = getState();
        const cheatEnabled = Boolean(state?.cheatEnabled);
        const fogActive = Boolean(window.NULLFIELD_FOG?.isActive?.());
        const blackoutActive = Boolean(window.NULLFIELD_BLACKOUT?.isActive?.());
        control.hidden = !cheatEnabled;
        if (!cheatEnabled) closeFieldAnomalyMenu();
        nullZoneOption.classList.toggle("is-active", active);
        nullZoneOption.querySelector("strong").textContent = active ? "END NULL ZONE" : "NULL ZONE";
        nullZoneOption.querySelector("small").textContent = active
            ? `${remainingTurns} TURN${remainingTurns === 1 ? "" : "S"} REMAINING · SELECT TO END`
            : fogActive || blackoutActive
                ? "Unavailable while another anomaly is active"
                : "41-tile lock region · 0.8% / turn · 5–12 turns";
        nullZoneOption.querySelector(".nf-field-anomaly-option-state").textContent = active ? "■" : "↗";
        nullZoneOption.setAttribute("aria-label", active ? "End Null Zone" : "Start Null Zone");
        nullZoneOption.disabled = !active && (state?.phase !== "PLAY" || fogActive || blackoutActive);
        control.querySelector(".nf-field-anomaly-trigger")?.classList.toggle(
            "is-active",
            active || fogActive || blackoutActive
        );
    }

    function notifyStateChange(isActive, reason = "") {
        window.dispatchEvent(new CustomEvent("nullfield:nullzonechange", {
            detail: {
                active: isActive,
                center: center ? { ...center } : null,
                radius: CONFIG.radius,
                cells: isActive ? getZoneCells().length : 0,
                remainingTurns,
                source,
                reason,
                chancePerTurn: CONFIG.chancePerTurn
            }
        }));
    }

    function startNullZone(origin = "random") {
        if (active || !matchIsRunning()) return false;
        if (window.NULLFIELD_FOG?.isActive?.() || window.NULLFIELD_BLACKOUT?.isActive?.()) return false;

        active = true;
        source = origin;
        // Keep the full diamond inside the 20 × 20 board: valid centres are
        // rows/columns 4 through 15, inclusive.
        center = {
            row: randomInt(CONFIG.radius, BOARD_SIZE - CONFIG.radius - 1),
            col: randomInt(CONFIG.radius, BOARD_SIZE - CONFIG.radius - 1)
        };
        remainingTurns = randomInt(CONFIG.minDurationTurns, CONFIG.maxDurationTurns);

        createVisualLayers();
        applyZoneTiles();
        screenGlitch.classList.add("is-active");
        boardFrame.classList.add("is-active");
        document.body.classList.add("nf-null-zone-active");
        gameContainer.classList.add("nf-null-zone-active");
        showTitleMessage();
        notifyStateChange(true, "started");
        refreshFieldAnomalyControl();
        return true;
    }

    function stopNullZone(reason = "duration") {
        if (!active) return false;
        active = false;
        remainingTurns = 0;
        screenGlitch?.classList.remove("is-active");
        boardFrame?.classList.remove("is-active");
        document.body.classList.remove("nf-null-zone-active");
        gameContainer.classList.remove("nf-null-zone-active");
        clearZoneTiles();
        hideTitleMessage();
        notifyStateChange(false, reason);
        source = null;
        center = null;
        refreshFieldAnomalyControl();
        return true;
    }

    function resetAnomaly(shouldCheckAgain = false) {
        if (active) stopNullZone("match-reset");
        active = false;
        remainingTurns = 0;
        source = null;
        center = null;
        document.body.classList.remove("nf-null-zone-active");
        gameContainer.classList.remove("nf-null-zone-active");
        screenGlitch?.classList.remove("is-active");
        boardFrame?.classList.remove("is-active");
        clearZoneTiles();
        hideTitleMessage();
        refreshFieldAnomalyControl();
        if (shouldCheckAgain) {
            window.setTimeout(() => {
                if (matchIsRunning()) checkForRandomNullZone();
            }, 80);
        }
    }

    function checkForRandomNullZone() {
        if (active || !matchIsRunning()) return false;
        if (window.NULLFIELD_FOG?.isActive?.() || window.NULLFIELD_BLACKOUT?.isActive?.()) return false;
        if (Math.random() < CONFIG.chancePerTurn) return startNullZone("random");
        return false;
    }

    function handleTurnChange(event) {
        const manual = Boolean(event.detail?.manual);
        if (active) {
            remainingTurns -= 1;
            if (remainingTurns <= 0) stopNullZone("duration");
            else refreshFieldAnomalyControl();
            return;
        }
        if (!manual) checkForRandomNullZone();
    }

    createVisualLayers();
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
    window.addEventListener("nullfield:fogchange", refreshFieldAnomalyControl);
    window.addEventListener("nullfield:blackoutchange", refreshFieldAnomalyControl);
    window.addEventListener("nullfield:gameover", () => {
        if (active) stopNullZone("game-over");
    });
    window.addEventListener("nullfield:reset", () => resetAnomaly(false));
    window.addEventListener("nullfield:loaded", () => resetAnomaly(false));
    document.addEventListener("nullfield:menu-new-game", () => resetAnomaly(true));
    document.addEventListener("nullfield:menu-continue", () => resetAnomaly(false));
    document.addEventListener("nullfield:menu-return", () => resetAnomaly(false));

    window.NULLFIELD_NULL_ZONE = Object.freeze({
        isActive: () => active,
        contains,
        getState: () => ({
            active,
            center: center ? { ...center } : null,
            radius: CONFIG.radius,
            remainingTurns,
            source,
            chancePerTurn: CONFIG.chancePerTurn
        }),
        start: () => startNullZone("cheat-api"),
        stop: () => stopNullZone("manual-api"),
        toggle: () => active ? stopNullZone("manual-api") : startNullZone("cheat-api")
    });
})();
