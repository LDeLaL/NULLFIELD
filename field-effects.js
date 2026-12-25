/* ================================================================
   NULLFIELD — SHARED FIELD EFFECTS (OPTIMIZED)
   Keeps the violet/blue aurora and random square lighting while
   removing per-tile shimmer layers and geometric line flashes.
   ================================================================ */
(() => {
    "use strict";

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
    const BOARD_SQUARE_SELECTOR = ".board-square, .test-space-square";
    const boards = [
        document.getElementById("chessboard"),
        document.getElementById("test-space-board")
    ].filter(Boolean);
    const boardCaches = new WeakMap();
    const activeSchedulers = new WeakSet();
    const activeObservers = new WeakSet();
    const activeListeners = new WeakSet();

    // Preserve the atmosphere's existing palette and broad composition with
    // fewer animated layers (the third ribbon and second sweep were redundant).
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
            "nf-aurora-ribbon nf-aurora-ribbon--second"
        ].forEach(className => {
            const ribbon = document.createElement("span");
            ribbon.className = className;
            field.appendChild(ribbon);
        });

        const sweep = document.createElement("span");
        sweep.className = "nf-aurora-sweep";
        field.appendChild(sweep);

        // Fewer, deterministic dust points keep the same atmosphere at lower cost.
        let seed = name === "game" ? 9137 : 5279;
        const random = () => {
            seed = (seed * 48271) % 2147483647;
            return seed / 2147483647;
        };
        for (let i = 0; i < 18; i += 1) {
            const star = document.createElement("i");
            star.className = "nf-ambient-star";
            star.style.setProperty("--nf-star-x", `${(random() * 96 + 2).toFixed(2)}%`);
            star.style.setProperty("--nf-star-y", `${(random() * 94 + 3).toFixed(2)}%`);
            star.style.setProperty("--nf-star-size", `${(random() * 2 + .8).toFixed(2)}px`);
            star.style.setProperty("--nf-star-duration", `${(random() * 9 + 11).toFixed(2)}s`);
            star.style.setProperty("--nf-star-delay", `-${(random() * 25).toFixed(2)}s`);
            field.appendChild(star);
        }

        host.prepend(field);
    }

    function ensureEventLayer(square) {
        let layer = square.querySelector(":scope > .nf-tile-event");
        if (!layer) {
            layer = document.createElement("span");
            layer.className = "nf-tile-event";
            layer.setAttribute("aria-hidden", "true");
            square.appendChild(layer);
        }
        return layer;
    }

    function decorateSquare(square) {
        if (!square) return;
        ensureEventLayer(square);
    }

    function rebuildBoardCache(board) {
        const squares = Array.from(board.querySelectorAll(BOARD_SQUARE_SELECTOR));
        const byCoord = new Map();
        for (const square of squares) {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            if (Number.isInteger(row) && Number.isInteger(col)) {
                byCoord.set(`${row},${col}`, square);
            }
        }
        boardCaches.set(board, { squares, byCoord });
        return boardCaches.get(board);
    }

    function boardIsVisible(board) {
        return Boolean(board && board.isConnected && !board.closest("[hidden]"));
    }

    function pickUnique(source, count) {
        const pool = source.slice();
        const picked = [];
        while (pool.length && picked.length < count) {
            const index = Math.floor(Math.random() * pool.length);
            picked.push(pool[index]);
            pool.splice(index, 1);
        }
        return picked;
    }

    // A single delegated listener handles completed flashes; no timer per tile.
    function observeFlashCompletion(board) {
        if (!board || activeListeners.has(board)) return;
        activeListeners.add(board);
        board.addEventListener("animationend", event => {
            if (event.animationName !== "nf-random-square-flash") return;
            const square = event.target.closest?.(BOARD_SQUARE_SELECTOR);
            if (!square) return;
            square.classList.remove("nf-random-flash");
            square.style.removeProperty("--nf-event-delay");
        });
    }

    function triggerSquare(square, delay = 0) {
        if (!square?.isConnected || square.classList.contains("nf-random-flash")) return;
        square.style.setProperty("--nf-event-delay", `${delay.toFixed(3)}s`);
        square.classList.add("nf-random-flash");
    }

    function randomTileBurst(board) {
        const cache = boardCaches.get(board) || rebuildBoardCache(board);
        if (!cache.squares.length) return;

        let chosen = [];
        if (Math.random() < .66) {
            // Independent random tiles.
            chosen = pickUnique(cache.squares, 2 + Math.floor(Math.random() * 5));
        } else {
            // A small irregular cluster. No rows, columns, or geometric streaks.
            const centerRow = Math.floor(Math.random() * 20);
            const centerCol = Math.floor(Math.random() * 20);
            const offsets = [
                [0, 0], [-1, 0], [1, 0], [0, -1], [0, 1],
                [-1, -1], [1, 1], [-1, 1], [1, -1]
            ];
            const count = 3 + Math.floor(Math.random() * 3);
            chosen = pickUnique(offsets, count)
                .map(([dr, dc]) => cache.byCoord.get(`${centerRow + dr},${centerCol + dc}`))
                .filter(Boolean);
        }

        chosen.forEach((square, index) => {
            triggerSquare(square, Math.random() * .09 + index * .014);
        });
    }

    function scheduleTileEffects(board) {
        if (!board || activeSchedulers.has(board) || reducedMotion) return;
        activeSchedulers.add(board);

        const randomLoop = () => {
            window.setTimeout(() => {
                if (!board.isConnected) return;
                if (boardIsVisible(board)) randomTileBurst(board);
                randomLoop();
            }, 1150 + Math.random() * 900);
        };

        randomLoop();
    }

    function decorateBoard(board) {
        if (!board) return;
        board.querySelectorAll(BOARD_SQUARE_SELECTOR).forEach(decorateSquare);
        rebuildBoardCache(board);
        observeFlashCompletion(board);
        observeBoard(board);
        scheduleTileEffects(board);
    }

    // Watch only direct board children. Piece/effect changes inside a square
    // no longer wake this observer during every game render.
    function observeBoard(board) {
        if (!board || activeObservers.has(board) || !("MutationObserver" in window)) return;
        activeObservers.add(board);

        const observer = new MutationObserver(records => {
            let addedSquares = false;
            records.forEach(record => {
                if (record.target !== board) return;
                record.addedNodes.forEach(node => {
                    if (node.nodeType !== 1) return;
                    if (node.matches?.(BOARD_SQUARE_SELECTOR)) {
                        decorateSquare(node);
                        addedSquares = true;
                    }
                    node.querySelectorAll?.(BOARD_SQUARE_SELECTOR).forEach(square => {
                        decorateSquare(square);
                        addedSquares = true;
                    });
                });
            });
            if (addedSquares) rebuildBoardCache(board);
        });

        observer.observe(board, { childList: true });
    }

    buildAmbientField(document.getElementById("main-menu"), "menu");
    buildAmbientField(document.getElementById("game-container"), "game");
    boards.forEach(decorateBoard);

    window.NULLFIELD_FIELD_EFFECTS = Object.freeze({ decorateSquare, decorateBoard });
})();
