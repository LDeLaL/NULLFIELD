/* ================================================================
   NULLFIELD — SHARED FIELD EFFECTS
   Continuous aurora movement + calm, diagonal tile waves + rare flashes.
   Visual-only: does not read or modify game state.
   ================================================================ */
(() => {
    "use strict";

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
    const boards = [
        document.getElementById("chessboard"),
        document.getElementById("test-space-board")
    ].filter(Boolean);
    const activeSchedulers = new WeakSet();

    function buildAmbientField(host, name) {
        if (!host || host.querySelector(`:scope > .nf-ambient-field[data-field="${name}"]`)) return;
        const field = document.createElement("div");
        field.className = "nf-ambient-field";
        field.dataset.field = name;
        field.setAttribute("aria-hidden", "true");

        [
            "nf-aurora-blob nf-aurora-blob--violet",
            "nf-aurora-blob nf-aurora-blob--blue",
            "nf-aurora-blob nf-aurora-blob--magenta"
        ].forEach(className => {
            const blob = document.createElement("span");
            blob.className = className;
            field.appendChild(blob);
        });

        [
            "nf-aurora-ribbon",
            "nf-aurora-ribbon nf-aurora-ribbon--second",
            "nf-aurora-ribbon nf-aurora-ribbon--third"
        ].forEach(className => {
            const ribbon = document.createElement("span");
            ribbon.className = className;
            field.appendChild(ribbon);
        });

        const sweep = document.createElement("span");
        sweep.className = "nf-aurora-sweep";
        field.appendChild(sweep);

        // A restrained field of drifting dust-lights. Their positions and phases
        // are deterministic so a screen does not reshuffle on every redraw.
        let seed = name === "game" ? 9137 : 5279;
        const random = () => {
            seed = (seed * 48271) % 2147483647;
            return seed / 2147483647;
        };
        for (let i = 0; i < 24; i += 1) {
            const star = document.createElement("i");
            star.className = "nf-ambient-star";
            star.style.setProperty("--nf-star-x", `${(random() * 96 + 2).toFixed(2)}%`);
            star.style.setProperty("--nf-star-y", `${(random() * 94 + 3).toFixed(2)}%`);
            star.style.setProperty("--nf-star-size", `${(random() * 1.8 + .7).toFixed(2)}px`);
            star.style.setProperty("--nf-star-duration", `${(random() * 10 + 13).toFixed(2)}s`);
            star.style.setProperty("--nf-star-delay", `-${(random() * 23).toFixed(2)}s`);
            field.appendChild(star);
        }
        host.prepend(field);
    }

    function tileSeed(row, col) {
        let value = ((row + 17) * 73856093) ^ ((col + 31) * 19349663) ^ ((row * col + 11) * 83492791);
        value = Math.abs(value | 0);
        return value >>> 0;
    }

    function decorateSquare(square) {
        if (!square) return;
        let row = Number(square.dataset.row);
        let col = Number(square.dataset.col);
        if (!Number.isFinite(row)) row = 0;
        if (!Number.isFinite(col)) col = 0;
        const seed = tileSeed(row, col);

        let layer = square.querySelector(":scope > .nf-tile-ambient");
        if (!layer) {
            layer = document.createElement("span");
            layer.className = "nf-tile-ambient";
            layer.setAttribute("aria-hidden", "true");
            square.prepend(layer);
        }

        // Every square participates in one broad diagonal wave. Only a modest
        // subset gets an extra-bright wave or a travelling glint.
        square.classList.add("nf-ambient-square");
        square.classList.toggle("nf-tile-wave-accent", seed % 7 === 2);
        square.classList.toggle("nf-tile-glint", seed % 19 === 3);

        if (square.dataset.nfAmbientReady !== "true") {
            const jitter = ((seed >>> 10) % 1000) / 1000 * .34;
            const waveDelay = (row + col) * .19 + jitter;
            const waveOpacity = square.classList.contains("nf-tile-wave-accent")
                ? (.29 + ((seed >>> 18) % 100) / 1000)
                : (.18 + ((seed >>> 18) % 100) / 1500);
            const glintDelay = ((seed >>> 5) % 9000) / 1000;
            const glintDuration = 19 + ((seed >>> 14) % 700) / 100;

            square.style.setProperty("--nf-wave-delay", `${waveDelay.toFixed(2)}s`);
            square.style.setProperty("--nf-wave-duration", "30s");
            square.style.setProperty("--nf-wave-opacity", waveOpacity.toFixed(2));
            square.style.setProperty("--nf-glint-delay", `-${glintDelay.toFixed(2)}s`);
            square.style.setProperty("--nf-glint-duration", `${glintDuration.toFixed(2)}s`);
            square.dataset.nfAmbientReady = "true";
        }
    }

    function boardIsVisible(board) {
        if (!board || !board.isConnected) return false;
        if (board.closest("[hidden]")) return false;
        return true;
    }

    function scheduleRandomFlash(board) {
        if (!board || activeSchedulers.has(board) || reducedMotion) return;
        activeSchedulers.add(board);

        const loop = () => {
            // Much slower than the previous version: flashes are occasional
            // accents, while the wave provides the continuous visual rhythm.
            window.setTimeout(() => {
                if (!board.isConnected) return;
                if (boardIsVisible(board)) {
                    const squares = board.querySelectorAll(".board-square, .test-space-square");
                    if (squares.length) {
                        const count = Math.random() < .08 ? 2 : 1;
                        for (let i = 0; i < count; i += 1) {
                            const square = squares[Math.floor(Math.random() * squares.length)];
                            if (!square) continue;
                            square.classList.remove("nf-random-flash");
                            void square.offsetWidth;
                            square.classList.add("nf-random-flash");
                            window.setTimeout(() => square.classList.remove("nf-random-flash"), 1300);
                        }
                    }
                }
                loop();
            }, 3800 + Math.random() * 2700);
        };
        loop();
    }

    function decorateBoard(board) {
        if (!board) return;
        board.querySelectorAll(".board-square, .test-space-square").forEach(decorateSquare);
        scheduleRandomFlash(board);
    }

    // Main menu contains TEST SPACE, so its field is shared by that view.
    buildAmbientField(document.getElementById("main-menu"), "menu");
    buildAmbientField(document.getElementById("game-container"), "game");
    boards.forEach(decorateBoard);

    window.NULLFIELD_FIELD_EFFECTS = Object.freeze({ decorateSquare, decorateBoard });
})();
