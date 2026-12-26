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
    const GLITCH_VARIANTS = ["nf-glitch-corrupt", "nf-glitch-fracture", "nf-glitch-overload"];
    const GLITCH_TRIGGER_CHANCE = 0.90;
    const boards = [
        document.getElementById("chessboard"),
        document.getElementById("test-space-board")
    ].filter(Boolean);
    const activeSchedulers = new WeakSet();
    const activeObservers = new WeakSet();
    const activeAnimationListeners = new WeakSet();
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
        // One compact overlay per square; its two pseudo-elements handle light and error art.
        ensureLayer(square, "nf-tile-fx");
        square.classList.add("nf-ambient-square");
        // Remove legacy wave/glint classes and their timing variables.
        square.classList.remove("nf-tile-wave-alt", "nf-tile-wave-accent", "nf-tile-wave-boost", "nf-tile-glint", "nf-structured-flash");
        ["--nf-base-delay", "--nf-wave-a-delay", "--nf-wave-b-delay", "--nf-glint-delay", "--nf-glint-duration"].forEach(key => square.style.removeProperty(key));
    }

    function boardIsVisible(board) {
        if (!board || !board.isConnected || board.closest("[hidden]") || document.visibilityState === "hidden") return false;
        // Do not run tile timers while the board is detached from layout (e.g. another menu is open).
        if (typeof board.getClientRects === "function" && board.getClientRects().length === 0) return false;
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

    function shuffleSquares(squares) {
        const shuffled = squares.slice();
        for (let i = shuffled.length - 1; i > 0; i -= 1) {
            const j = randomInt(i + 1);
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    }

    function takeNextSquare(state, kind, squares) {
        const bagKey = `${kind}Bag`;
        const indexKey = `${kind}Index`;
        if (!state[bagKey]?.length || state[indexKey] >= state[bagKey].length) {
            state[bagKey] = shuffleSquares(squares);
            state[indexKey] = 0;
        }
        const square = state[bagKey][state[indexKey]];
        state[indexKey] += 1;
        return square;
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
            for (let offset = 0; offset < length; offset += 1) squares.push(byPosition.get(`${row},${startCol + offset}`));
        } else if (pattern === 1) {
            const col = randomInt(colCount);
            const startRow = randomInt(Math.max(1, rowCount - length + 1));
            for (let offset = 0; offset < length; offset += 1) squares.push(byPosition.get(`${startRow + offset},${col}`));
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

    function randomTileBurst(cache, patterned = false) {
        const { squares } = cache;
        if (!squares.length) return [];
        let selected;
        if (patterned && Math.random() < 0.36) selected = randomPattern(cache);
        else selected = pickUnique(squares, patterned ? 2 + randomInt(3) : 1);
        if (!selected.length) selected = pickUnique(squares, 1);
        return selected.map((square, index) => ({
            square,
            delay: randomBetween(0.04, patterned ? 0.9 : 0.65) + index * Math.random() * 0.11,
            duration: reducedMotion ? randomBetween(1850, 2450) : randomBetween(2350, 3250)
        }));
    }

    function updateNextLightAt(state, now) {
        let next = state.nextPatternAt || Infinity;
        state.nextAt.forEach(time => { if (time < next) next = time; });
        state.nextLightAt = Number.isFinite(next) ? next : now + 1200;
    }

    function triggerBurst(events, cache) {
        const mainSquares = new Set(events.map(event => event.square));
        const neighborEvents = new Map();
        const offsets = [
            [-1, -1], [-1, 0], [-1, 1],
            [0, -1],           [0, 1],
            [1, -1],  [1, 0],  [1, 1]
        ];

        // Restore the first version's soft eight-cell echo without adding DOM nodes.
        if (cache?.byPosition) {
            events.forEach(({ square, delay, duration }) => {
                const row = Number(square.dataset.row);
                const col = Number(square.dataset.col);
                if (!Number.isInteger(row) || !Number.isInteger(col)) return;

                offsets.forEach(([rowOffset, colOffset]) => {
                    const neighbor = cache.byPosition.get(`${row + rowOffset},${col + colOffset}`);
                    if (!neighbor || mainSquares.has(neighbor)) return;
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
                });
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

    function triggerGlitchBurst(events, cache) {
        if (!events.length) return;

        const mainSquares = new Set(events.map(event => event.square));
        const echoEvents = new Map();
        const offsets = [
            [-1, -1], [-1, 0], [-1, 1],
            [0, -1],           [0, 1],
            [1, -1],  [1, 0],  [1, 1]
        ];

        // A few surrounding cells receive a much softer red-violet signal echo.
        // Diagonal echoes are less frequent and weaker to keep the board readable.
        events.forEach(({ square, delay }) => {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            if (!Number.isInteger(row) || !Number.isInteger(col)) return;

            offsets.forEach(([rowOffset, colOffset]) => {
                const diagonal = rowOffset !== 0 && colOffset !== 0;
                // Echo all eight adjacent cells. Diagonals stay softer than edge neighbors.
                const neighbor = cache.byPosition.get(`${row + rowOffset},${col + colOffset}`);
                if (!neighbor || mainSquares.has(neighbor)) return;

                const next = {
                    square: neighbor,
                    delay: delay + randomBetween(0.055, 0.145),
                    duration: reducedMotion ? randomBetween(620, 760) : randomBetween(720, 1020),
                    strength: diagonal ? randomBetween(0.13, 0.18) : randomBetween(0.24, 0.31)
                };
                const previous = echoEvents.get(neighbor);
                if (!previous || next.strength > previous.strength) echoEvents.set(neighbor, next);
            });
        });

        const prepared = events.map(({ square, delay, duration }) => {
            const token = String((Number(square.dataset.nfGlitchToken) || 0) + 1);
            const variant = GLITCH_VARIANTS[randomInt(GLITCH_VARIANTS.length)];
            square.dataset.nfGlitchToken = token;
            square.style.setProperty("--nf-glitch-delay", `${delay.toFixed(3)}s`);
            square.style.setProperty("--nf-glitch-duration", `${duration.toFixed(0)}ms`);
            square.style.setProperty("--nf-glitch-shift-x", `${randomBetween(-0.7, 0.7).toFixed(2)}px`);
            square.style.setProperty("--nf-glitch-shift-y", `${randomBetween(-0.45, 0.45).toFixed(2)}px`);
            square.classList.remove("nf-glitch-burst", ...GLITCH_VARIANTS);
            return { square, token, variant };
        });

        const preparedEchoes = Array.from(echoEvents.values()).map(({ square, delay, duration, strength }) => {
            const token = String((Number(square.dataset.nfGlitchEchoToken) || 0) + 1);
            square.dataset.nfGlitchEchoToken = token;
            square.style.setProperty("--nf-glitch-echo-delay", `${delay.toFixed(3)}s`);
            square.style.setProperty("--nf-glitch-echo-duration", `${duration.toFixed(0)}ms`);
            square.style.setProperty("--nf-glitch-echo-strength", strength.toFixed(3));
            square.classList.remove("nf-glitch-echo");
            return { square, token };
        });

        // One frame batches all class changes. CSS animationend handles cleanup,
        // avoiding a timeout for every glowing/error tile.
        window.requestAnimationFrame(() => {
            prepared.forEach(({ square, token, variant }) => {
                if (!square.isConnected || square.dataset.nfGlitchToken !== token) return;
                square.classList.add("nf-glitch-burst", variant);
            });
            preparedEchoes.forEach(({ square, token }) => {
                if (!square.isConnected || square.dataset.nfGlitchEchoToken !== token) return;
                square.classList.add("nf-glitch-echo");
            });
        });
    }

    function bindEffectAnimationCleanup(board) {
        if (!board || activeAnimationListeners.has(board)) return;
        activeAnimationListeners.add(board);

        board.addEventListener("animationend", event => {
            const layer = event.target;
            if (!layer || !layer.classList?.contains("nf-tile-fx")) return;
            const square = layer.parentElement;
            if (!square) return;

            if (event.animationName === "nf-barrier-tile-on") {
                square.classList.remove("nf-glitch-burst", ...GLITCH_VARIANTS);
                ["--nf-glitch-delay", "--nf-glitch-duration", "--nf-glitch-shift-x", "--nf-glitch-shift-y"]
                    .forEach(property => square.style.removeProperty(property));
            } else if (event.animationName === "nf-glitch-echo-fade") {
                square.classList.remove("nf-glitch-echo");
                ["--nf-glitch-echo-delay", "--nf-glitch-echo-duration", "--nf-glitch-echo-strength"]
                    .forEach(property => square.style.removeProperty(property));
            }
        });
    }

    function scheduleTileEffects(board) {
        if (!board || activeSchedulers.has(board)) return;
        activeSchedulers.add(board);
        const state = {
            timer: null,
            cache: null,
            nextAt: new Map(),
            nextPatternAt: 0,
            nextLightAt: 0,
            glitchBag: [],
            glitchIndex: 0,
            nextGlitchAt: 0,
            wasVisible: false
        };

        const loop = () => {
            if (!board.isConnected) return;
            if (!boardIsVisible(board)) {
                state.wasVisible = false;
                state.nextAt.clear();
                state.timer = window.setTimeout(loop, 1400);
                return;
            }

            const cache = squareCache.get(board) || cacheBoardSquares(board);
            const { squares } = cache;
            if (!squares.length) {
                state.timer = window.setTimeout(loop, 900);
                return;
            }

            if (state.cache !== cache) {
                state.cache = cache;
                state.wasVisible = false;
                state.glitchBag = shuffleSquares(squares);
                state.glitchIndex = 0;
            }

            const now = performance.now();
            if (!state.wasVisible) {
                state.nextAt.clear();
                const earlyCells = new Set(pickUnique(squares, Math.min(14, squares.length)));
                squares.forEach(square => {
                    state.nextAt.set(square, now + (earlyCells.has(square)
                        ? randomBetween(220, 1600)
                        : randomBetween(17500, 68000)));
                });
                state.nextPatternAt = now + randomBetween(8500, 14000);
                state.nextGlitchAt = now + randomBetween(420, 760);
                state.wasVisible = true;
                updateNextLightAt(state, now);
            }

            // The expensive 400-square light scan runs only when a light event is due,
            // not on every high-frequency glitch tick.
            if (now >= state.nextLightAt) {
                const dueSquares = [];
                state.nextAt.forEach((time, square) => {
                    if (time <= now) dueSquares.push(square);
                });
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
                        state.nextAt.set(square, now + randomBetween(1100, 3900));
                    }
                });

                if (state.nextPatternAt <= now) {
                    randomTileBurst(cache, true).forEach(event => eventsBySquare.set(event.square, event));
                    state.nextPatternAt = now + randomBetween(8500, 21000);
                }

                if (eventsBySquare.size) triggerBurst(Array.from(eventsBySquare.values()), cache);
                updateNextLightAt(state, now);
            }

            // Keep the optimized shuffled-cell glitch scheduler independent of tile lighting.
            if (now >= state.nextGlitchAt) {
                if (Math.random() < GLITCH_TRIGGER_CHANCE) {
                    const count = Math.random() < 0.018 ? 2 : 1;
                    const events = [];
                    for (let index = 0; index < count; index += 1) {
                        const square = takeNextSquare(state, "glitch", squares);
                        if (!square) continue;
                        events.push({
                            square,
                            delay: reducedMotion ? randomBetween(0.04, 0.10) : randomBetween(0.045, 0.16),
                            duration: reducedMotion ? randomBetween(560, 720) : randomBetween(760, 1120)
                        });
                    }
                    if (events.length) triggerGlitchBurst(events, cache);
                }
                state.nextGlitchAt = now + randomBetween(300, 470);
            }

            const wait = Math.min(state.nextLightAt, state.nextGlitchAt) - performance.now();
            state.timer = window.setTimeout(loop, Math.max(75, wait));
        };

        state.timer = window.setTimeout(loop, 240 + Math.random() * 280);
    }

    function decorateBoard(board) {
        if (!board) return;
        const cache = cacheBoardSquares(board);
        cache.squares.forEach(decorateSquare);
        bindEffectAnimationCleanup(board);
        observeBoard(board);
        scheduleTileEffects(board);
    }

    function observeBoard(board) {
        if (!board || activeObservers.has(board) || !("MutationObserver" in window)) return;
        activeObservers.add(board);
        const observer = new MutationObserver(records => {
            let boardStructureChanged = false;
            records.forEach(record => {
                // Squares are direct children of both board grids. Ignore nested
                // piece/marker mutations, which happen during normal gameplay.
                if (record.target !== board) return;
                if (record.addedNodes.length || record.removedNodes.length) boardStructureChanged = true;
            });
            if (!boardStructureChanged) return;

            const cache = cacheBoardSquares(board);
            cache.squares.forEach(decorateSquare);
        });
        observer.observe(board, { childList: true });
    }

    buildAmbientField(document.getElementById("main-menu"), "menu");
    boards.forEach(decorateBoard);

    window.NULLFIELD_FIELD_EFFECTS = Object.freeze({ decorateSquare, decorateBoard });
})();
