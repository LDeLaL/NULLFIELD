/* ================================================================
   NULLFIELD — SHARED FIELD EFFECTS (V5)
   The background aurora is intentionally kept as in V4.
   Board lighting combines overlapping tile waves, random groups,
   and orderly geometric flashes. Visual-only; no game-state changes.
   ================================================================ */
(() => {
    "use strict";

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
    const BOARD_SQUARE_SELECTOR = ".board-square, .test-space-square";
    const boards = [
        document.getElementById("chessboard"),
        document.getElementById("test-space-board")
    ].filter(Boolean);
    const activeSchedulers = new WeakSet();
    const activeObservers = new WeakSet();

    // Keep the existing V4 aurora composition unchanged.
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

        const secondSweep = document.createElement("span");
        secondSweep.className = "nf-aurora-sweep nf-aurora-sweep--second";
        field.appendChild(secondSweep);

        // Stable positions make the ambient dust feel continuous between views.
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
            star.style.setProperty("--nf-star-size", `${(random() * 2.0 + .8).toFixed(2)}px`);
            star.style.setProperty("--nf-star-duration", `${(random() * 9 + 11).toFixed(2)}s`);
            star.style.setProperty("--nf-star-delay", `-${(random() * 25).toFixed(2)}s`);
            field.appendChild(star);
        }
        host.prepend(field);
    }

    function tileSeed(row, col) {
        let value = ((row + 17) * 73856093) ^ ((col + 31) * 19349663) ^ ((row * col + 11) * 83492791);
        value = Math.abs(value | 0);
        return value >>> 0;
    }

    function ensureLayer(square, className) {
        let layer = square.querySelector(`:scope > .${className}`);
        if (!layer) {
            layer = document.createElement("span");
            layer.className = className;
            layer.setAttribute("aria-hidden", "true");
            square.appendChild(layer);
        }
        return layer;
    }

    function decorateSquare(square) {
        if (!square) return;
        ensureLayer(square, "nf-tile-event");
        square.classList.add("nf-ambient-square");
        // Remove legacy wave/glint classes and their timing variables.
        square.classList.remove("nf-tile-wave-alt", "nf-tile-wave-accent", "nf-tile-wave-boost", "nf-tile-glint", "nf-structured-flash");
        ["--nf-base-delay", "--nf-wave-a-delay", "--nf-wave-b-delay", "--nf-glint-delay", "--nf-glint-duration"].forEach(key => square.style.removeProperty(key));
    }

    function boardIsVisible(board) {
        if (!board || !board.isConnected || board.closest("[hidden]")) return false;
        return true;
    }

    function pickUnique(source, count) {
        const pool = source.slice();
        const picked = [];
        while (pool.length && picked.length < count) {
            picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        }
        return picked;
    }

    function triggerSquare(square, delay = 0, duration = 1500) {
        if (!square?.isConnected) return;
        const nextToken = String((Number(square.dataset.nfRandomFlashToken) || 0) + 1);
        square.dataset.nfRandomFlashToken = nextToken;
        square.style.setProperty("--nf-event-delay", `${delay.toFixed(3)}s`);
        square.style.setProperty("--nf-flash-duration", `${duration.toFixed(0)}ms`);
        square.classList.remove("nf-random-flash");
        // Restart only this tile's one-shot animation.
        void square.offsetWidth;
        square.classList.add("nf-random-flash");
        window.setTimeout(() => {
            if (square.dataset.nfRandomFlashToken !== nextToken) return;
            square.classList.remove("nf-random-flash");
            square.style.removeProperty("--nf-event-delay");
            square.style.removeProperty("--nf-flash-duration");
        }, delay * 1000 + duration + 100);
    }

    function randomTileBurst(board) {
        const squares = Array.from(board.querySelectorAll(BOARD_SQUARE_SELECTOR));
        if (!squares.length) return;
        // Keep each event sparse: one to three fully illuminated square tiles.
        const count = 1 + Math.floor(Math.random() * 3);
        pickUnique(squares, count).forEach((square, index) => {
            const delay = Math.random() * 1.25 + index * (0.12 + Math.random() * 0.42);
            const duration = 1050 + Math.random() * 1450;
            triggerSquare(square, delay, duration);
        });
    }

    function scheduleTileEffects(board) {
        if (!board || activeSchedulers.has(board) || reducedMotion) return;
        activeSchedulers.add(board);
        const loop = () => {
            // Randomized pause avoids a visible repeating rhythm.
            const wait = 2600 + Math.random() * 6800;
            window.setTimeout(() => {
                if (!board.isConnected) return;
                if (boardIsVisible(board)) randomTileBurst(board);
                loop();
            }, wait);
        };
        window.setTimeout(loop, 900 + Math.random() * 5200);
    }

    function decorateBoard(board) {
        if (!board) return;
        board.querySelectorAll(BOARD_SQUARE_SELECTOR).forEach(decorateSquare);
        observeBoard(board);
        scheduleTileEffects(board);
    }

    function observeBoard(board) {
        if (!board || activeObservers.has(board) || !("MutationObserver" in window)) return;
        activeObservers.add(board);
        const observer = new MutationObserver(records => {
            const changedSquares = new Set();
            records.forEach(record => {
                const targetSquare = record.target.nodeType === 1
                    ? record.target.closest?.(BOARD_SQUARE_SELECTOR)
                    : null;
                if (targetSquare) changedSquares.add(targetSquare);
                record.addedNodes.forEach(node => {
                    if (node.nodeType !== 1) return;
                    if (node.matches?.(BOARD_SQUARE_SELECTOR)) changedSquares.add(node);
                    node.querySelectorAll?.(BOARD_SQUARE_SELECTOR).forEach(square => changedSquares.add(square));
                });
            });
            changedSquares.forEach(decorateSquare);
        });
        observer.observe(board, { childList: true, subtree: true });
    }

    buildAmbientField(document.getElementById("main-menu"), "menu");
    buildAmbientField(document.getElementById("game-container"), "game");
    boards.forEach(decorateBoard);

    window.NULLFIELD_FIELD_EFFECTS = Object.freeze({ decorateSquare, decorateBoard });
})();
