/* ================================================================
   NULLFIELD — SHARED FIELD EFFECTS (V6)
   Shared aurora, randomized board lighting, and digital tile glitches.
   Most flashes are single tiles or small groups; geometric bursts are rare.
   Visual-only; no game-state changes.
   ================================================================ */
(() => {
    "use strict";

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
    const BOARD_SQUARE_SELECTOR = ".board-square, .test-space-square";
    const GLITCH_VARIANTS = ["nf-glitch-rgb", "nf-glitch-tear", "nf-glitch-pixel", "nf-glitch-static"];
    const GLITCH_TRIGGER_CHANCE = 0.84;
    const boards = [
        document.getElementById("chessboard"),
        document.getElementById("test-space-board")
    ].filter(Boolean);
    const activeSchedulers = new WeakSet();
    const activeObservers = new WeakSet();
    const squareCache = new WeakMap();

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

        // Use the same stable dust positions in the menu and the live match.
        let seed = 5279;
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
        ensureLayer(square, "nf-tile-neighbor-event");
        ensureLayer(square, "nf-tile-event");
        ensureLayer(square, "nf-tile-glitch");
        square.classList.add("nf-ambient-square");
        square.classList.remove("nf-glitch-burst", ...GLITCH_VARIANTS);
        // Remove legacy wave/glint classes and their timing variables.
        square.classList.remove("nf-tile-wave-alt", "nf-tile-wave-accent", "nf-tile-wave-boost", "nf-tile-glint", "nf-structured-flash");
        ["--nf-base-delay", "--nf-wave-a-delay", "--nf-wave-b-delay", "--nf-glint-delay", "--nf-glint-duration"].forEach(key => square.style.removeProperty(key));
    }

    function boardIsVisible(board) {
        if (!board || !board.isConnected || board.closest("[hidden]") || document.visibilityState === "hidden") return false;
        return true;
    }

    function cacheBoardSquares(board) {
        const squares = Array.from(board.querySelectorAll(BOARD_SQUARE_SELECTOR));
        const byPosition = new Map();
        let rowCount = 0;
        let colCount = 0;
        squares.forEach(square => {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            if (!Number.isInteger(row) || !Number.isInteger(col)) return;
            byPosition.set(`${row},${col}`, square);
            rowCount = Math.max(rowCount, row + 1);
            colCount = Math.max(colCount, col + 1);
        });
        const cache = { squares, byPosition, rowCount, colCount };
        squareCache.set(board, cache);
        return cache;
    }

    function randomInt(maxExclusive) {
        return Math.floor(Math.random() * maxExclusive);
    }

    function randomBetween(min, max) {
        return min + Math.random() * (max - min);
    }

    function pickUnique(squares, count) {
        const picked = [];
        const used = new Set();
        const target = Math.min(count, squares.length);
        while (picked.length < target) {
            const index = randomInt(squares.length);
            if (used.has(index)) continue;
            used.add(index);
            picked.push(squares[index]);
        }
        return picked;
    }

    function randomPattern(cache) {
        const { byPosition, rowCount, colCount } = cache;
        if (rowCount < 2 || colCount < 2) return [];
        const length = Math.min(3 + randomInt(3), rowCount, colCount);
        const pattern = randomInt(4);
        const squares = [];

        if (pattern === 0) {
            const row = randomInt(rowCount);
            const startCol = randomInt(Math.max(1, colCount - length + 1));
            for (let offset = 0; offset < length; offset += 1) {
                squares.push(byPosition.get(`${row},${startCol + offset}`));
            }
        } else if (pattern === 1) {
            const col = randomInt(colCount);
            const startRow = randomInt(Math.max(1, rowCount - length + 1));
            for (let offset = 0; offset < length; offset += 1) {
                squares.push(byPosition.get(`${startRow + offset},${col}`));
            }
        } else {
            const startRow = pattern === 2
                ? randomInt(Math.max(1, rowCount - length + 1))
                : length - 1 + randomInt(Math.max(1, rowCount - length + 1));
            const startCol = randomInt(Math.max(1, colCount - length + 1));
            for (let offset = 0; offset < length; offset += 1) {
                const row = pattern === 2 ? startRow + offset : startRow - offset;
                squares.push(byPosition.get(`${row},${startCol + offset}`));
            }
        }
        return squares.filter(Boolean);
    }

    function triggerBurst(events, cache) {
        const mainSquares = new Set(events.map(event => event.square));
        const neighborEvents = new Map();

        // Give the eight immediately surrounding cells a much softer echo of the main glow.
        // A map prevents overlapping bursts from stacking duplicate neighbor animations.
        if (cache?.byPosition) {
            events.forEach(({ square, delay, duration }) => {
                const row = Number(square.dataset.row);
                const col = Number(square.dataset.col);
                if (!Number.isInteger(row) || !Number.isInteger(col)) return;

                for (let rowOffset = -1; rowOffset <= 1; rowOffset += 1) {
                    for (let colOffset = -1; colOffset <= 1; colOffset += 1) {
                        if (rowOffset === 0 && colOffset === 0) continue;
                        const neighbor = cache.byPosition.get(`${row + rowOffset},${col + colOffset}`);
                        if (!neighbor || mainSquares.has(neighbor)) continue;

                                        const diagonal = rowOffset !== 0 && colOffset !== 0;
                        const next = {
                            square: neighbor,
                            delay: delay + randomBetween(0.045, 0.19),
                            duration: duration * randomBetween(0.62, 0.78),
                            strength: diagonal ? 0.075 : 0.12
                        };
                        const previous = neighborEvents.get(neighbor);
                        if (!previous) {
                            neighborEvents.set(neighbor, next);
                        } else {
                            previous.delay = Math.min(previous.delay, next.delay);
                            previous.duration = Math.max(previous.duration, next.duration);
                            previous.strength = Math.max(previous.strength, next.strength);
                        }
                    }
                }
            });
        }

        const prepared = events.map(({ square, delay, duration }) => {
            const token = String((Number(square.dataset.nfRandomFlashToken) || 0) + 1);
            square.dataset.nfRandomFlashToken = token;
            square.style.setProperty("--nf-event-delay", `${delay.toFixed(3)}s`);
            square.style.setProperty("--nf-flash-duration", `${duration.toFixed(0)}ms`);
            square.classList.remove("nf-random-flash");
            return { square, delay, duration, token };
        });

        const preparedNeighbors = Array.from(neighborEvents.values()).map(({ square, delay, duration, strength }) => {
            const token = String((Number(square.dataset.nfNeighborFlashToken) || 0) + 1);
            square.dataset.nfNeighborFlashToken = token;
            square.style.setProperty("--nf-neighbor-delay", `${delay.toFixed(3)}s`);
            square.style.setProperty("--nf-neighbor-duration", `${duration.toFixed(0)}ms`);
            square.style.setProperty("--nf-neighbor-strength", String(strength));
            square.classList.remove("nf-neighbor-flash");
            return { square, delay, duration, token };
        });

        // Restart selected tiles and their softer neighbors together without layout reads.
        window.requestAnimationFrame(() => {
            prepared.forEach(({ square, delay, duration, token }) => {
                if (!square.isConnected || square.dataset.nfRandomFlashToken !== token) return;
                square.classList.add("nf-random-flash");
                window.setTimeout(() => {
                    if (square.dataset.nfRandomFlashToken !== token) return;
                    square.classList.remove("nf-random-flash");
                    square.style.removeProperty("--nf-event-delay");
                    square.style.removeProperty("--nf-flash-duration");
                }, delay * 1000 + duration + 120);
            });

            preparedNeighbors.forEach(({ square, delay, duration, token }) => {
                if (!square.isConnected || square.dataset.nfNeighborFlashToken !== token) return;
                square.classList.add("nf-neighbor-flash");
                window.setTimeout(() => {
                    if (square.dataset.nfNeighborFlashToken !== token) return;
                    square.classList.remove("nf-neighbor-flash");
                    square.style.removeProperty("--nf-neighbor-delay");
                    square.style.removeProperty("--nf-neighbor-duration");
                    square.style.removeProperty("--nf-neighbor-strength");
                }, delay * 1000 + duration + 120);
            });
        });
    }

    function triggerGlitchBurst(events) {
        if (!events.length) return;

        const prepared = events.map(({ square, delay, duration }) => {
            const token = String((Number(square.dataset.nfGlitchToken) || 0) + 1);
            const variant = GLITCH_VARIANTS[randomInt(GLITCH_VARIANTS.length)];
            square.dataset.nfGlitchToken = token;
            square.style.setProperty("--nf-glitch-delay", `${delay.toFixed(3)}s`);
            square.style.setProperty("--nf-glitch-duration", `${duration.toFixed(0)}ms`);
            square.style.setProperty("--nf-glitch-intensity", randomBetween(0.66, 1.0).toFixed(2));
            square.style.setProperty("--nf-glitch-shift-x", `${randomBetween(-3.8, 3.8).toFixed(1)}px`);
            square.style.setProperty("--nf-glitch-shift-y", `${randomBetween(-1.8, 1.8).toFixed(1)}px`);
            square.style.setProperty("--nf-glitch-skew", `${randomBetween(-5.5, 5.5).toFixed(1)}deg`);
            square.classList.remove("nf-glitch-burst", ...GLITCH_VARIANTS);
            return { square, delay, duration, token, variant };
        });

        // One frame boundary cleanly restarts the tiny overlay animation without reflow reads.
        window.requestAnimationFrame(() => {
            prepared.forEach(({ square, delay, duration, token, variant }) => {
                if (!square.isConnected || square.dataset.nfGlitchToken !== token) return;
                square.classList.add("nf-glitch-burst", variant);
                window.setTimeout(() => {
                    if (square.dataset.nfGlitchToken !== token) return;
                    square.classList.remove("nf-glitch-burst", ...GLITCH_VARIANTS);
                    [
                        "--nf-glitch-delay",
                        "--nf-glitch-duration",
                        "--nf-glitch-intensity",
                        "--nf-glitch-shift-x",
                        "--nf-glitch-shift-y",
                        "--nf-glitch-skew"
                    ].forEach(property => square.style.removeProperty(property));
                }, delay * 1000 + duration + 100);
            });
        });
    }

    function randomTileBurst(cache, patterned = false) {
        const { squares } = cache;
        if (!squares.length) return [];

        let selected;
        if (patterned && Math.random() < 0.36) {
            // Rare rows, columns, and diagonals add a brief regular pattern.
            selected = randomPattern(cache);
        } else {
            selected = pickUnique(squares, patterned ? 2 + randomInt(3) : 1);
        }
        if (!selected.length) selected = pickUnique(squares, 1);

        return selected.map((square, index) => ({
            square,
            // Each cell gets its own independently randomized delay and duration.
            delay: randomBetween(0.04, patterned ? 0.9 : 0.65) + index * Math.random() * 0.11,
            duration: reducedMotion ? randomBetween(1850, 2450) : randomBetween(2350, 3250)
        }));
    }

    function scheduleTileEffects(board) {
        if (!board || activeSchedulers.has(board)) return;
        activeSchedulers.add(board);
        const state = {
            timer: null,
            nextAt: new Map(),
            nextGlitchAt: new Map(),
            nextPatternAt: 0,
            wasVisible: false
        };

        const loop = () => {
            if (!board.isConnected) return;
            if (!boardIsVisible(board)) {
                state.wasVisible = false;
                state.nextAt.clear();
                state.timer = window.setTimeout(loop, 1100);
                return;
            }

            const cache = squareCache.get(board) || cacheBoardSquares(board);
            const { squares } = cache;
            if (!squares.length) {
                state.timer = window.setTimeout(loop, 800);
                return;
            }

            const now = performance.now();
            if (!state.wasVisible) {
                // Show a few random cells quickly, then spread the rest over time.
                state.nextAt.clear();
                state.nextGlitchAt.clear();
                const earlyCells = new Set(pickUnique(squares, Math.min(14, squares.length)));
                const earlyGlitchCells = new Set(pickUnique(squares, Math.min(8, squares.length)));
                squares.forEach(square => {
                    state.nextAt.set(square, now + (earlyCells.has(square)
                        ? randomBetween(220, 1600)
                        : randomBetween(17500, 68000)));
                    // The first few glitches arrive quickly; all remaining cells are
                    // independently staggered so the board never flashes as one wall.
                    state.nextGlitchAt.set(square, now + (earlyGlitchCells.has(square)
                        ? randomBetween(1100, 4800)
                        : randomBetween(18000, 42000)));
                });
                state.nextPatternAt = now + randomBetween(8500, 14000);
                state.wasVisible = true;
            }

            const currentSquares = new Set(squares);
            state.nextAt.forEach((_, square) => {
                if (!currentSquares.has(square)) state.nextAt.delete(square);
            });
            state.nextGlitchAt.forEach((_, square) => {
                if (!currentSquares.has(square)) state.nextGlitchAt.delete(square);
            });
            squares.forEach(square => {
                if (!state.nextAt.has(square)) state.nextAt.set(square, now + randomBetween(650, 3600));
                if (!state.nextGlitchAt.has(square)) state.nextGlitchAt.set(square, now + randomBetween(6500, 18000));
            });

            const dueSquares = [];
            const dueGlitchSquares = [];
            let nextAt = state.nextPatternAt;
            squares.forEach(square => {
                const squareTime = state.nextAt.get(square);
                if (squareTime <= now) {
                    dueSquares.push(square);
                } else {
                    nextAt = Math.min(nextAt, squareTime);
                }

                const glitchTime = state.nextGlitchAt.get(square);
                if (glitchTime <= now) {
                    dueGlitchSquares.push(square);
                } else {
                    nextAt = Math.min(nextAt, glitchTime);
                }
            });

            // A resumed tab can have many overdue cells; stagger extras to avoid a flash wall.
            const firingSquares = pickUnique(dueSquares, Math.min(7, dueSquares.length));
            const firingSet = new Set(firingSquares);
            const eventsBySquare = new Map();
            dueSquares.forEach(square => {
                if (firingSet.has(square)) {
                    eventsBySquare.set(square, {
                        square,
                        delay: randomBetween(0.035, 0.52),
                        duration: reducedMotion ? randomBetween(1850, 2450) : randomBetween(2350, 3250)
                    });
                    state.nextAt.set(square, now + randomBetween(14000, 50000));
                } else {
                    const retryAt = now + randomBetween(1100, 3900);
                    state.nextAt.set(square, retryAt);
                    nextAt = Math.min(nextAt, retryAt);
                }
            });

            if (state.nextPatternAt <= now) {
                const patternEvents = randomTileBurst(cache, true);
                patternEvents.forEach(event => eventsBySquare.set(event.square, event));
                state.nextPatternAt = now + randomBetween(8500, 21000);
                nextAt = Math.min(nextAt, state.nextPatternAt);
            }

            if (eventsBySquare.size) triggerBurst(Array.from(eventsBySquare.values()), cache);

            if (dueGlitchSquares.length) {
                // Limit catch-up bursts after a suspended tab, while normal play keeps
                // each square on its own randomized 26–58 second cycle.
                const firingGlitches = pickUnique(dueGlitchSquares, Math.min(8, dueGlitchSquares.length));
                const firingSet = new Set(firingGlitches);
                const glitchEvents = [];
                dueGlitchSquares.forEach(square => {
                    if (!firingSet.has(square)) {
                        const retryAt = now + randomBetween(420, 1500);
                        state.nextGlitchAt.set(square, retryAt);
                        nextAt = Math.min(nextAt, retryAt);
                        return;
                    }

                    if (Math.random() < GLITCH_TRIGGER_CHANCE) {
                        glitchEvents.push({
                            square,
                            delay: reducedMotion ? randomBetween(0.02, 0.22) : randomBetween(0.012, 0.34),
                            duration: reducedMotion ? randomBetween(620, 900) : randomBetween(430, 880)
                        });
                    }
                    const nextGlitch = now + randomBetween(26000, 58000);
                    state.nextGlitchAt.set(square, nextGlitch);
                    nextAt = Math.min(nextAt, nextGlitch);
                });
                if (glitchEvents.length) triggerGlitchBurst(glitchEvents);
            }

            state.timer = window.setTimeout(loop, Math.max(90, nextAt - performance.now()));
        };

        state.timer = window.setTimeout(loop, 280 + Math.random() * 520);
    }

    function decorateBoard(board) {
        if (!board) return;
        const cache = cacheBoardSquares(board);
        cache.squares.forEach(decorateSquare);
        observeBoard(board);
        scheduleTileEffects(board);
    }

    function observeBoard(board) {
        if (!board || activeObservers.has(board) || !("MutationObserver" in window)) return;
        activeObservers.add(board);
        const observer = new MutationObserver(records => {
            const changedSquares = new Set();
            let boardSquaresChanged = false;
            records.forEach(record => {
                const targetSquare = record.target.nodeType === 1
                    ? record.target.closest?.(BOARD_SQUARE_SELECTOR)
                    : null;
                if (targetSquare) changedSquares.add(targetSquare);
                record.addedNodes.forEach(node => {
                    if (node.nodeType !== 1) return;
                    if (record.target === board && (node.matches?.(BOARD_SQUARE_SELECTOR) || node.querySelector?.(BOARD_SQUARE_SELECTOR))) {
                        boardSquaresChanged = true;
                    }
                    if (node.matches?.(BOARD_SQUARE_SELECTOR)) changedSquares.add(node);
                    node.querySelectorAll?.(BOARD_SQUARE_SELECTOR).forEach(square => changedSquares.add(square));
                });
                record.removedNodes.forEach(node => {
                    if (record.target === board && node.nodeType === 1 &&
                        (node.matches?.(BOARD_SQUARE_SELECTOR) || node.querySelector?.(BOARD_SQUARE_SELECTOR))) {
                        boardSquaresChanged = true;
                    }
                });
            });
            if (boardSquaresChanged) cacheBoardSquares(board);
            changedSquares.forEach(decorateSquare);
        });
        observer.observe(board, { childList: true, subtree: true });
    }

    buildAmbientField(document.getElementById("main-menu"), "menu");
    boards.forEach(decorateBoard);

    window.NULLFIELD_FIELD_EFFECTS = Object.freeze({ decorateSquare, decorateBoard });
})();
