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
        for (let i = 0; i < 32; i += 1) {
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
        let row = Number(square.dataset.row);
        let col = Number(square.dataset.col);
        if (!Number.isFinite(row)) row = 0;
        if (!Number.isFinite(col)) col = 0;
        const seed = tileSeed(row, col);

        ensureLayer(square, "nf-tile-ambient");
        ensureLayer(square, "nf-tile-pattern");
        ensureLayer(square, "nf-tile-event");

        square.classList.add("nf-ambient-square");
        square.classList.toggle("nf-tile-wave-alt", seed % 3 === 1);
        square.classList.toggle("nf-tile-wave-accent", seed % 4 === 1);
        square.classList.toggle("nf-tile-wave-boost", seed % 13 === 6);
        square.classList.toggle("nf-tile-glint", seed % 7 === 2);

        if (square.dataset.nfAmbientReady !== "true") {
            const jitterA = ((seed >>> 9) % 1000) / 1000 * .8;
            const jitterB = ((seed >>> 17) % 1000) / 1000 * .9;
            const baseDelay = ((seed >>> 5) % 12000) / 1000;
            const waveADelay = (row + col) * .205 + jitterA;
            const waveBDelay = (row + (19 - col)) * .19 + jitterB;
            const glintDelay = ((seed >>> 4) % 15000) / 1000;
            const glintDuration = 12 + ((seed >>> 13) % 1100) / 100;

            let peak = .19;
            if (square.classList.contains("nf-tile-wave-accent")) peak = .25;
            if (square.classList.contains("nf-tile-wave-boost")) peak = .31;

            square.style.setProperty("--nf-base-delay", `-${baseDelay.toFixed(2)}s`);
            square.style.setProperty("--nf-wave-a-delay", `-${waveADelay.toFixed(2)}s`);
            square.style.setProperty("--nf-wave-b-delay", `-${waveBDelay.toFixed(2)}s`);
            square.style.setProperty("--nf-wave-a-peak", peak.toFixed(2));
            square.style.setProperty("--nf-wave-b-peak", (square.classList.contains("nf-tile-wave-alt") ? .21 : .14).toFixed(2));
            square.style.setProperty("--nf-glint-delay", `-${glintDelay.toFixed(2)}s`);
            square.style.setProperty("--nf-glint-duration", `${glintDuration.toFixed(2)}s`);
            square.dataset.nfAmbientReady = "true";
        }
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

    function triggerSquare(square, className, delay = 0) {
        if (!square?.isConnected) return;
        const tokenKey = className === "nf-random-flash" ? "nfRandomFlashToken" : "nfPatternFlashToken";
        const nextToken = String((Number(square.dataset[tokenKey]) || 0) + 1);
        square.dataset[tokenKey] = nextToken;
        square.style.setProperty("--nf-event-delay", `${delay.toFixed(3)}s`);
        square.classList.remove(className);
        void square.offsetWidth;
        square.classList.add(className);

        const lifetime = (className === "nf-random-flash" ? 1120 : 1320) + delay * 1000;
        window.setTimeout(() => {
            if (square.dataset[tokenKey] !== nextToken) return;
            square.classList.remove(className);
            // Only clear the delay when neither kind of event is still using it.
            if (!square.classList.contains("nf-random-flash") && !square.classList.contains("nf-structured-flash")) {
                square.style.removeProperty("--nf-event-delay");
            }
        }, lifetime);
    }

    function randomTileBurst(board) {
        const squares = Array.from(board.querySelectorAll(BOARD_SQUARE_SELECTOR));
        if (!squares.length) return;
        const byCoord = new Map(squares.map(square => [`${square.dataset.row},${square.dataset.col}`, square]));
        const mode = Math.random();
        let chosen = [];

        if (mode < .58) {
            // Several unrelated tiles blink together, each with its own slight delay.
            chosen = pickUnique(squares, 2 + Math.floor(Math.random() * 5));
        } else if (mode < .84) {
            // A small irregular cluster, rather than a single isolated point.
            const centerRow = Math.floor(Math.random() * 20);
            const centerCol = Math.floor(Math.random() * 20);
            const offsets = [[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,1],[-1,1],[1,-1]];
            const candidates = offsets
                .sort(() => Math.random() - .5)
                .slice(0, 4 + Math.floor(Math.random() * 3));
            chosen = candidates
                .map(([dr, dc]) => byCoord.get(`${centerRow + dr},${centerCol + dc}`))
                .filter(Boolean);
        } else {
            // Occasionally a short random row or column fragment joins the scatter.
            const horizontal = Math.random() < .5;
            const fixed = Math.floor(Math.random() * 20);
            const start = Math.floor(Math.random() * 13);
            const length = 4 + Math.floor(Math.random() * 5);
            for (let i = 0; i < length; i += 1) {
                const r = horizontal ? fixed : start + i;
                const c = horizontal ? start + i : fixed;
                const square = byCoord.get(`${r},${c}`);
                if (square) chosen.push(square);
            }
        }

        pickUnique(chosen, chosen.length).forEach((square, index) => {
            triggerSquare(square, "nf-random-flash", Math.random() * .13 + index * .012);
        });
    }

    function buildGeometricPattern(board) {
        const squares = Array.from(board.querySelectorAll(BOARD_SQUARE_SELECTOR));
        if (!squares.length) return [];
        const byCoord = new Map(squares.map(square => [`${square.dataset.row},${square.dataset.col}`, square]));
        const pattern = Math.floor(Math.random() * 6);
        const chosen = [];
        const add = (row, col) => {
            const square = byCoord.get(`${row},${col}`);
            if (square && !chosen.includes(square)) chosen.push(square);
        };

        if (pattern === 0) {
            // A row segment travels from left to right.
            const row = Math.floor(Math.random() * 20);
            const start = Math.floor(Math.random() * 9);
            const length = 9 + Math.floor(Math.random() * 7);
            for (let i = 0; i < length; i += 1) add(row, start + i);
        } else if (pattern === 1) {
            // A column segment travels from top to bottom.
            const col = Math.floor(Math.random() * 20);
            const start = Math.floor(Math.random() * 9);
            const length = 9 + Math.floor(Math.random() * 7);
            for (let i = 0; i < length; i += 1) add(start + i, col);
        } else if (pattern === 2 || pattern === 3) {
            // A diagonal chain, in either direction.
            const startRow = Math.floor(Math.random() * 12);
            const startCol = pattern === 2 ? Math.floor(Math.random() * 12) : 8 + Math.floor(Math.random() * 12);
            const direction = pattern === 2 ? 1 : -1;
            const length = 7 + Math.floor(Math.random() * 8);
            for (let i = 0; i < length; i += 1) add(startRow + i, startCol + direction * i);
        } else if (pattern === 4) {
            // A cross with short parallel arms.
            const row = 4 + Math.floor(Math.random() * 12);
            const col = 4 + Math.floor(Math.random() * 12);
            for (let offset = -4; offset <= 4; offset += 1) {
                add(row, col + offset);
                add(row + offset, col);
            }
        } else {
            // Two adjacent diagonal traces create a soft chevron-like wave.
            const startRow = Math.floor(Math.random() * 9);
            const startCol = 2 + Math.floor(Math.random() * 8);
            for (let i = 0; i < 11; i += 1) {
                add(startRow + i, startCol + i);
                add(startRow + i, startCol + i + 2);
            }
        }
        return chosen;
    }

    function scheduleTileEffects(board) {
        if (!board || activeSchedulers.has(board) || reducedMotion) return;
        activeSchedulers.add(board);

        const randomLoop = () => {
            window.setTimeout(() => {
                if (!board.isConnected) return;
                if (boardIsVisible(board)) randomTileBurst(board);
                randomLoop();
            }, 820 + Math.random() * 760);
        };

        const patternLoop = () => {
            window.setTimeout(() => {
                if (!board.isConnected) return;
                if (boardIsVisible(board)) {
                    const chosen = buildGeometricPattern(board);
                    chosen.forEach((square, index) => {
                        triggerSquare(square, "nf-structured-flash", index * .038);
                    });
                }
                patternLoop();
            }, 3600 + Math.random() * 2100);
        };

        randomLoop();
        patternLoop();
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
