/* ================================================================
   NULLFIELD — SHARED FIELD EFFECTS
   Adds aurora layers and staggered per-square light animations to
   both the main match and TEST SPACE. Visual-only; no game state.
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

        const blobClasses = [
            "nf-aurora-blob nf-aurora-blob--violet",
            "nf-aurora-blob nf-aurora-blob--blue",
            "nf-aurora-blob nf-aurora-blob--magenta"
        ];
        blobClasses.forEach(className => {
            const blob = document.createElement("span");
            blob.className = className;
            field.appendChild(blob);
        });

        ["", " nf-aurora-ribbon--second", " nf-aurora-ribbon--third"].forEach(suffix => {
            const ribbon = document.createElement("span");
            ribbon.className = `nf-aurora-ribbon${suffix}`;
            field.appendChild(ribbon);
        });

        const sweep = document.createElement("span");
        sweep.className = "nf-aurora-sweep";
        field.appendChild(sweep);

        // Sparse drifting dust-stars add depth without covering controls.
        let seed = name === "game" ? 9137 : 5279;
        const random = () => {
            seed = (seed * 48271) % 2147483647;
            return seed / 2147483647;
        };
        for (let i = 0; i < 30; i += 1) {
            const star = document.createElement("i");
            star.className = "nf-ambient-star";
            star.style.setProperty("--nf-star-x", `${(random() * 96 + 2).toFixed(2)}%`);
            star.style.setProperty("--nf-star-y", `${(random() * 94 + 3).toFixed(2)}%`);
            star.style.setProperty("--nf-star-size", `${(random() * 2.1 + .8).toFixed(2)}px`);
            star.style.setProperty("--nf-star-duration", `${(random() * 9 + 9).toFixed(2)}s`);
            star.style.setProperty("--nf-star-delay", `-${(random() * 18).toFixed(2)}s`);
            field.appendChild(star);
        }
        host.prepend(field);
    }

    function tileSeed(row, col) {
        let value = (row + 17) * 73856093 ^ (col + 31) * 19349663 ^ (row * col + 11) * 83492791;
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
        square.classList.add("nf-ambient-square");
        square.classList.toggle("nf-tile-glint", seed % 5 === 0 || seed % 13 === 4);
        square.classList.toggle("nf-tile-hotspot", seed % 17 === 3);

        // Every tile has its own phase and cycle length. A small row/column
        // component keeps a travelling rhythm while the hash adds randomness.
        if (square.dataset.nfAmbientReady !== "true") {
            const phase = ((seed % 10000) / 10000) * 15 + ((row + col) % 7) * .19;
            const duration = 7.2 + ((seed >>> 8) % 1000) / 1000 * 8.8;
            const opacity = .48 + ((seed >>> 19) % 1000) / 1000 * .46;
            const glintDelay = ((seed >>> 4) % 11000) / 1000;
            const glintDuration = 5.8 + ((seed >>> 13) % 800) / 1000 * 5.5;
            square.style.setProperty("--nf-tile-delay", `-${phase.toFixed(2)}s`);
            square.style.setProperty("--nf-tile-duration", `${duration.toFixed(2)}s`);
            square.style.setProperty("--nf-tile-opacity", opacity.toFixed(2));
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
            window.setTimeout(() => {
                if (!board.isConnected) return;
                if (boardIsVisible(board)) {
                    const squares = board.querySelectorAll(".board-square, .test-space-square");
                    if (squares.length) {
                        const count = Math.random() < .22 ? 2 : 1;
                        for (let i = 0; i < count; i += 1) {
                            const square = squares[Math.floor(Math.random() * squares.length)];
                            if (!square) continue;
                            square.classList.remove("nf-random-flash");
                            // Restart the short burst animation if the same cell is chosen twice.
                            void square.offsetWidth;
                            square.classList.add("nf-random-flash");
                            window.setTimeout(() => square.classList.remove("nf-random-flash"), 980);
                        }
                    }
                }
                loop();
            }, 820 + Math.random() * 1180);
        };
        loop();
    }

    function decorateBoard(board) {
        if (!board) return;
        board.querySelectorAll(".board-square, .test-space-square").forEach(decorateSquare);
        scheduleRandomFlash(board);
    }

    buildAmbientField(document.getElementById("main-menu"), "menu");
    buildAmbientField(document.getElementById("game-container"), "game");
    boards.forEach(decorateBoard);

    // Public visual-only hook used when either board is rebuilt or a TEST SPACE
    // square is redrawn after placing/removing a piece or range marker.
    window.NULLFIELD_FIELD_EFFECTS = Object.freeze({ decorateSquare, decorateBoard });

    // Board creation and TEST SPACE square redraws call decorateBoard/decorateSquare
    // directly, so no DOM-wide observer or gameplay-state hook is necessary.
})();
