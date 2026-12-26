/* ================================================================
   NULLFIELD — SHARED FIELD EFFECTS (V6)
   Shared aurora, randomized board lighting, and digital tile glitches.
   Tile glows remain soft; structured glitches form larger, occasional clusters.
   Visual-only; no game-state changes.
   ================================================================ */
(() => {
    "use strict";

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
    const BOARD_SQUARE_SELECTOR = ".board-square, .test-space-square";
    const GLITCH_VARIANTS = ["nf-glitch-corrupt", "nf-glitch-fracture", "nf-glitch-overload"];
    const GLITCH_TRIGGER_CHANCE = 0.92;
    const GLITCH_PATTERN_CHANCE = 0.65;
    const GLITCH_DOUBLE_CHANCE = 0.17;
    const GLITCH_MASS_GROUP_CHANCE = 0.20;
    const GLITCH_INTERVAL_MIN = 950;
    const GLITCH_INTERVAL_MAX = 1350;
    const boards = [
        document.getElementById("chessboard"),
        document.getElementById("test-space-board")
    ].filter(Boolean);
    const activeSchedulers = new WeakSet();
    const activeObservers = new WeakSet();
    const activeAnimationListeners = new WeakSet();
    const squareCache = new WeakMap();
    const activeMainGlitchDeadlines = new WeakMap();
    const activeEchoGlitchDeadlines = new WeakMap();
    const activeRandomLightDeadlines = new WeakMap();
    const activeNeighborLightDeadlines = new WeakMap();
    const schedulerStates = new WeakMap();
    let tileEffectsPaused = false;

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

    const performanceCheckedBoards = new WeakSet();

    function sampleBoardPerformance(board) {
        if (!board || performanceCheckedBoards.has(board)) return;
        performanceCheckedBoards.add(board);

        let previous = 0;
        let frames = 0;
        let totalDelta = 0;
        let slowFrames = 0;
        let verySlowFrames = 0;
        const sample = timestamp => {
            if (!board.isConnected) return;
            if (!boardIsVisible(board)) {
                // Allow the next visible-board scheduler pass to retry the sample.
                performanceCheckedBoards.delete(board);
                return;
            }
            if (previous) {
                const delta = timestamp - previous;
                totalDelta += delta;
                if (delta > 27) slowFrames += 1;
                if (delta > 45) verySlowFrames += 1;
            }
            previous = timestamp;
            frames += 1;
            if (frames < 18) {
                requestAnimationFrame(sample);
                return;
            }

            const average = totalDelta / Math.max(1, frames - 1);
            // One short sample: low mode starts below ~45 FPS; critical mode below ~22 FPS.
            // No permanent polling loop is left running after this check.
            if (average > 22 || slowFrames > 7) {
                document.documentElement.classList.add("nf-low-performance");
            }
            if (average > 48 || verySlowFrames > 6) {
                document.documentElement.classList.add("nf-critical-performance", "nf-low-performance");
            }
        };
        // Begin quickly, after the board has had time to show its first effects.
        window.setTimeout(() => requestAnimationFrame(sample), 150);
    }

    function cacheBoardSquares(board, knownSquares = null) {
        const squares = knownSquares || Array.from(board.querySelectorAll(BOARD_SQUARE_SELECTOR));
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
        // Resolve each square's eight neighbors once. Glitch events can then reuse
        // these references without rebuilding coordinate strings or scanning the board.
        const neighborOffsets = [
            [-1, -1, true], [-1, 0, false], [-1, 1, true],
            [0, -1, false],                  [0, 1, false],
            [1, -1, true],  [1, 0, false],  [1, 1, true]
        ];
        const neighborsBySquare = new Map();
        squares.forEach(square => {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            if (!Number.isInteger(row) || !Number.isInteger(col)) return;
            const neighbors = [];
            neighborOffsets.forEach(([dr, dc, diagonal]) => {
                const neighbor = byPosition.get(`${row + dr},${col + dc}`);
                if (neighbor) neighbors.push({ square: neighbor, diagonal });
            });
            neighborsBySquare.set(square, neighbors);
        });
        const cache = { squares, byPosition, neighborsBySquare, rowCount, colCount };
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

    // Larger error formations are intentionally separate from tile-light patterns.
    // This keeps the original soft-glow rhythm unchanged while glitch formations
    // can scale from long cracks to dense 4x5 corrupted regions.
    function randomGlitchPattern(cache, profile = "normal") {
        const { byPosition, rowCount, colCount } = cache;
        if (rowCount < 2 || colCount < 2) return [];

        // Favor compact blocks, which provide a visible large-scale cluster while
        // keeping the surrounding echo ring bounded on slow devices.
        const roll = Math.random();
        const mode = profile === "critical"
            ? (roll < 0.56 ? 3 : roll < 0.78 ? 0 : 1)
            : profile === "low"
                ? (roll < 0.48 ? 3 : roll < 0.70 ? 0 : roll < 0.92 ? 1 : roll < 0.96 ? 2 : 4)
                : (roll < 0.40 ? 3 : roll < 0.58 ? 0 : roll < 0.76 ? 1 : roll < 0.88 ? 2 : 4);
        const selected = new Set();
        const add = (row, col) => {
            const square = byPosition.get(`${row},${col}`);
            if (square) selected.add(square);
        };

        if (mode === 0) {
            // Long horizontal signal tear: 8–12 cells.
            const length = Math.min(8 + randomInt(5), colCount);
            const row = randomInt(rowCount);
            const start = randomInt(Math.max(1, colCount - length + 1));
            for (let col = start; col < start + length; col += 1) add(row, col);
        } else if (mode === 1) {
            // Long vertical signal tear: 8–12 cells.
            const length = Math.min(8 + randomInt(5), rowCount);
            const col = randomInt(colCount);
            const start = randomInt(Math.max(1, rowCount - length + 1));
            for (let row = start; row < start + length; row += 1) add(row, col);
        } else if (mode === 2) {
            // Diagonal cascade: 6–10 connected cells.
            const length = Math.min(6 + randomInt(5), rowCount, colCount);
            const down = Math.random() < 0.5;
            const startRow = down
                ? randomInt(Math.max(1, rowCount - length + 1))
                : length - 1 + randomInt(Math.max(1, rowCount - length + 1));
            const startCol = randomInt(Math.max(1, colCount - length + 1));
            for (let index = 0; index < length; index += 1) {
                add(down ? startRow + index : startRow - index, startCol + index);
            }
        } else if (mode === 3) {
            // Dense rectangular corruption: 3x3 through 4x5 (9–20 cells).
            const height = Math.min(3 + randomInt(2), rowCount);
            const width = Math.min(3 + randomInt(3), colCount);
            const startRow = randomInt(Math.max(1, rowCount - height + 1));
            const startCol = randomInt(Math.max(1, colCount - width + 1));
            for (let row = startRow; row < startRow + height; row += 1) {
                for (let col = startCol; col < startCol + width; col += 1) add(row, col);
            }
        } else {
            // Cross-shaped pulse: a strong centre with four arms.
            const centerRow = randomInt(rowCount);
            const centerCol = randomInt(colCount);
            const arm = 2 + randomInt(3);
            for (let offset = -arm; offset <= arm; offset += 1) {
                add(centerRow, centerCol + offset);
                add(centerRow + offset, centerCol);
            }
        }

        return Array.from(selected);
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

        // Use the board's cached adjacency lists instead of recalculating coordinates.
        events.forEach(({ square, delay, duration }) => {
            const neighbors = cache.neighborsBySquare.get(square) || [];
            neighbors.forEach(({ square: neighbor, diagonal }) => {
                if (mainSquares.has(neighbor)) return;
                const next = {
                    square: neighbor,
                    delay: delay + randomBetween(0.045, 0.19),
                    duration: duration * randomBetween(0.62, 0.78),
                    strength: diagonal ? 0.075 : 0.12
                };
                const previous = neighborEvents.get(neighbor);
                if (!previous) neighborEvents.set(neighbor, next);
                else {
                    previous.delay = Math.min(previous.delay, next.delay);
                    previous.duration = Math.max(previous.duration, next.duration);
                    previous.strength = Math.max(previous.strength, next.strength);
                }
            });
        });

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

        // Animationend cleanup is delegated once per board; no per-cell timers.
        window.requestAnimationFrame(() => {
            if (tileEffectsPaused) return;
            const now = performance.now();
            prepared.forEach(({ square, delay, duration, token }) => {
                if (!square.isConnected || square.dataset.nfRandomFlashToken !== token) return;
                square.classList.add("nf-random-flash");
                activeRandomLightDeadlines.set(square, now + delay * 1000 + duration);
            });
            preparedNeighbors.forEach(({ square, delay, duration, token }) => {
                if (!square.isConnected || square.dataset.nfNeighborFlashToken !== token) return;
                square.classList.add("nf-neighbor-flash");
                activeNeighborLightDeadlines.set(square, now + delay * 1000 + duration);
            });
        });
    }

    function activateEchoBatch(entries, state) {
        if (!entries.length) return;
        const prepared = entries.map(entry => {
            const { square } = entry;
            const token = String((Number(square.dataset.nfGlitchEchoToken) || 0) + 1);
            square.dataset.nfGlitchEchoToken = token;
            square.style.setProperty("--nf-glitch-echo-delay", `${entry.delay.toFixed(3)}s`);
            square.style.setProperty("--nf-glitch-echo-duration", `${entry.duration.toFixed(0)}ms`);
            square.style.setProperty("--nf-glitch-echo-strength", entry.strength.toFixed(3));
            square.style.setProperty("--nf-glitch-echo-cut-x", `${entry.cutX.toFixed(1)}%`);
            square.style.setProperty("--nf-glitch-echo-cut-y", `${entry.cutY.toFixed(1)}%`);
            square.classList.remove("nf-glitch-echo");
            return { ...entry, token };
        });

        window.requestAnimationFrame(() => {
            if (tileEffectsPaused) return;
            const now = performance.now();
            const retry = [];
            prepared.forEach(entry => {
                const { square, token } = entry;
                if (!square.isConnected || square.dataset.nfGlitchEchoToken !== token) return;
                let mainUntil = activeMainGlitchDeadlines.get(square) || 0;
                if (square.classList.contains("nf-glitch-burst") && mainUntil > now) {
                    retry.push({ ...entry, readyAt: mainUntil + 24 });
                    return;
                }
                if (square.classList.contains("nf-glitch-burst")) {
                    square.classList.remove("nf-glitch-burst", ...GLITCH_VARIANTS);
                    activeMainGlitchDeadlines.delete(square);
                }
                square.classList.add("nf-glitch-echo");
                activeEchoGlitchDeadlines.set(square, now + entry.delay * 1000 + entry.duration);
            });
            retry.forEach(entry => state.pendingEchoes.set(entry.square, entry));
            if (retry.length) schedulePendingEchoFlush(state);
        });
    }

    // One shared timer queues echoes that land on a tile currently showing a main
    // error. They appear immediately after that main error finishes instead of
    // being silently discarded; this prevents the occasional missing-neighbor bug.
    function schedulePendingEchoFlush(state) {
        if (!state.pendingEchoes.size) return;
        let earliest = Infinity;
        state.pendingEchoes.forEach(entry => {
            const mainUntil = activeMainGlitchDeadlines.get(entry.square) || 0;
            earliest = Math.min(earliest, Math.max(entry.readyAt || 0, mainUntil));
        });
        // If a newly queued echo can run sooner, pull the shared timer forward.
        if (state.pendingEchoTimer && state.pendingEchoAt <= earliest) return;
        if (state.pendingEchoTimer) window.clearTimeout(state.pendingEchoTimer);
        state.pendingEchoAt = earliest;
        const wait = Math.max(18, earliest - performance.now());
        state.pendingEchoTimer = window.setTimeout(() => {
            state.pendingEchoTimer = null;
            state.pendingEchoAt = 0;
            if (tileEffectsPaused) {
                state.pendingEchoes.clear();
                return;
            }
            const now = performance.now();
            const ready = [];
            state.pendingEchoes.forEach((entry, square) => {
                if (!square.isConnected) {
                    state.pendingEchoes.delete(square);
                    return;
                }
                let mainUntil = activeMainGlitchDeadlines.get(square) || 0;
                if (square.classList.contains("nf-glitch-burst") && mainUntil <= now) {
                    // Fallback for browsers that suppress animationend on a hidden tab.
                    square.classList.remove("nf-glitch-burst", ...GLITCH_VARIANTS);
                    activeMainGlitchDeadlines.delete(square);
                    mainUntil = 0;
                }
                const gate = Math.max(entry.readyAt || 0, mainUntil);
                if (!square.classList.contains("nf-glitch-burst") && gate <= now + 8) {
                    state.pendingEchoes.delete(square);
                    ready.push(entry);
                } else {
                    entry.readyAt = Math.max(gate, now + 70);
                }
            });
            activateEchoBatch(ready, state);
            schedulePendingEchoFlush(state);
        }, wait);
    }

    function triggerGlitchBurst(events, cache, state) {
        if (!events.length) return;

        const mainSquares = new Set(events.map(event => event.square));
        const echoEvents = new Map();
        const now = performance.now();
        const root = document.documentElement;
        const criticalMode = root.classList.contains("nf-critical-performance");
        const lowMode = criticalMode || root.classList.contains("nf-low-performance");

        // Every main tile builds a complete neighboring echo ring. Where two main
        // cells touch, their shared edge is omitted; the outer ring remains intact.
        events.forEach(({ square, delay }) => {
            const neighbors = cache.neighborsBySquare.get(square) || [];
            neighbors.forEach(({ square: neighbor, diagonal }) => {
                if (mainSquares.has(neighbor)) return;
                const next = {
                    square: neighbor,
                    delay: delay + randomBetween(0.035, 0.12),
                    duration: reducedMotion ? randomBetween(440, 570)
                        : criticalMode ? randomBetween(330, 460)
                        : lowMode ? randomBetween(420, 560)
                        : randomBetween(520, 720),
                    strength: diagonal ? randomBetween(0.20, 0.29) : randomBetween(0.32, 0.44),
                    cutX: randomBetween(8, 88),
                    cutY: randomBetween(10, 90),
                    readyAt: now
                };
                const previous = echoEvents.get(neighbor);
                if (!previous) echoEvents.set(neighbor, next);
                else {
                    previous.delay = Math.min(previous.delay, next.delay);
                    previous.duration = Math.max(previous.duration, next.duration);
                    previous.strength = Math.max(previous.strength, next.strength);
                }
            });
        });

        const prepared = events.map(({ square, delay, duration }) => {
            // A tile promoted to a main error cancels any queued softer echo.
            state.pendingEchoes.delete(square);
            const token = String((Number(square.dataset.nfGlitchToken) || 0) + 1);
            const variant = GLITCH_VARIANTS[randomInt(GLITCH_VARIANTS.length)];
            square.dataset.nfGlitchToken = token;
            square.style.setProperty("--nf-glitch-delay", `${delay.toFixed(3)}s`);
            square.style.setProperty("--nf-glitch-duration", `${duration.toFixed(0)}ms`);
            square.style.setProperty("--nf-glitch-shift-x", `${randomBetween(-0.45, 0.45).toFixed(2)}px`);
            square.style.setProperty("--nf-glitch-shift-y", `${randomBetween(-0.3, 0.3).toFixed(2)}px`);
            square.classList.remove("nf-glitch-echo", "nf-glitch-burst", ...GLITCH_VARIANTS);
            activeEchoGlitchDeadlines.delete(square);
            ["--nf-glitch-echo-delay", "--nf-glitch-echo-duration", "--nf-glitch-echo-strength", "--nf-glitch-echo-cut-x", "--nf-glitch-echo-cut-y"]
                .forEach(property => square.style.removeProperty(property));
            return { square, token, variant, delay, duration };
        });

        window.requestAnimationFrame(() => {
            if (tileEffectsPaused) return;
            const frameNow = performance.now();
            prepared.forEach(({ square, token, variant, delay, duration }) => {
                if (!square.isConnected || square.dataset.nfGlitchToken !== token) return;
                square.classList.add("nf-glitch-burst", variant);
                activeMainGlitchDeadlines.set(square, frameNow + delay * 1000 + duration);
            });
        });

        // Queue all adjacent echoes. If one of these cells is busy as a main tile
        // from a previous burst, the shared flush timer plays its echo afterwards.
        echoEvents.forEach(entry => {
            const { square } = entry;
            const existing = state.pendingEchoes.get(square);
            if (existing) {
                entry.strength = Math.max(entry.strength, existing.strength);
                entry.duration = Math.max(entry.duration, existing.duration);
                entry.delay = Math.min(entry.delay, existing.delay);
            }
            state.pendingEchoes.set(square, entry);
        });
        schedulePendingEchoFlush(state);
    }

    function bindEffectAnimationCleanup(board) {
        if (!board || activeAnimationListeners.has(board)) return;
        activeAnimationListeners.add(board);

        board.addEventListener("animationend", event => {
            const layer = event.target;
            if (!layer || !layer.classList?.contains("nf-tile-fx")) return;
            const square = layer.parentElement;
            if (!square) return;

            if (event.animationName === "nf-random-square-flash") {
                const deadline = activeRandomLightDeadlines.get(square) || 0;
                if (performance.now() + 24 < deadline) return;
                activeRandomLightDeadlines.delete(square);
                square.classList.remove("nf-random-flash");
                square.style.removeProperty("--nf-event-delay");
                square.style.removeProperty("--nf-flash-duration");
            } else if (event.animationName === "nf-neighbor-square-glow") {
                const deadline = activeNeighborLightDeadlines.get(square) || 0;
                if (performance.now() + 24 < deadline) return;
                activeNeighborLightDeadlines.delete(square);
                square.classList.remove("nf-neighbor-flash");
                ["--nf-neighbor-delay", "--nf-neighbor-duration", "--nf-neighbor-strength"]
                    .forEach(property => square.style.removeProperty(property));
            } else if (event.animationName === "nf-barrier-tile-on") {
                const deadline = activeMainGlitchDeadlines.get(square) || 0;
                if (performance.now() + 24 < deadline) return;
                activeMainGlitchDeadlines.delete(square);
                square.classList.remove("nf-glitch-burst", ...GLITCH_VARIANTS);
                ["--nf-glitch-delay", "--nf-glitch-duration", "--nf-glitch-shift-x", "--nf-glitch-shift-y"]
                    .forEach(property => square.style.removeProperty(property));
            } else if (event.animationName === "nf-glitch-echo-fragments") {
                const deadline = activeEchoGlitchDeadlines.get(square) || 0;
                if (performance.now() + 24 < deadline) return;
                activeEchoGlitchDeadlines.delete(square);
                square.classList.remove("nf-glitch-echo");
                ["--nf-glitch-echo-delay", "--nf-glitch-echo-duration", "--nf-glitch-echo-strength", "--nf-glitch-echo-cut-x", "--nf-glitch-echo-cut-y"]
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
            pendingEchoTimer: null,
            pendingEchoAt: 0,
            pendingEchoes: new Map(),
            wasVisible: false
        };

        const loop = () => {
            if (!board.isConnected) return;
            if (tileEffectsPaused) {
                state.wasVisible = false;
                state.nextAt.clear();
                state.pendingEchoes.clear();
                if (state.pendingEchoTimer) {
                    window.clearTimeout(state.pendingEchoTimer);
                    state.pendingEchoTimer = null;
                    state.pendingEchoAt = 0;
                }
                state.timer = window.setTimeout(loop, 1000);
                return;
            }
            if (!boardIsVisible(board)) {
                state.wasVisible = false;
                state.nextAt.clear();
                state.pendingEchoes.clear();
                if (state.pendingEchoTimer) {
                    window.clearTimeout(state.pendingEchoTimer);
                    state.pendingEchoTimer = null;
                    state.pendingEchoAt = 0;
                }
                state.timer = window.setTimeout(loop, 1400);
                return;
            }

            sampleBoardPerformance(board);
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
                state.nextGlitchAt = now + randomBetween(520, 850);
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

            // Adaptive visual budget: keep large, readable formations, but reduce
            // how many formations overlap when the browser is already struggling.
            if (now >= state.nextGlitchAt) {
                const root = document.documentElement;
                const critical = root.classList.contains("nf-critical-performance");
                const low = critical || root.classList.contains("nf-low-performance");
                const patternChance = critical ? 0.74 : low ? 0.69 : GLITCH_PATTERN_CHANCE;
                const massGroupChance = critical ? 0 : low ? 0.04 : GLITCH_MASS_GROUP_CHANCE;
                const doubleChance = critical ? 0.02 : low ? 0.05 : GLITCH_DOUBLE_CHANCE;
                const intervalMin = critical ? 3000 : low ? 1800 : GLITCH_INTERVAL_MIN;
                const intervalMax = critical ? 3600 : low ? 2300 : GLITCH_INTERVAL_MAX;

                if (Math.random() < GLITCH_TRIGGER_CHANCE) {
                    const events = [];
                    const roll = Math.random();
                    if (roll < patternChance) {
                        // Large structured cracks are now common; a second formation
                        // occasionally joins in normal mode, but not on very slow PCs.
                        const profile = critical ? "critical" : low ? "low" : "normal";
                        const formations = Math.random() < massGroupChance
                            ? [randomGlitchPattern(cache, profile), randomGlitchPattern(cache, profile)]
                            : [randomGlitchPattern(cache, profile)];
                        const added = new Set();
                        formations.forEach((patternSquares, groupIndex) => {
                            const patternStep = critical ? randomBetween(0.09, 0.13)
                                : low ? randomBetween(0.055, 0.085)
                                : randomBetween(0.025, 0.045);
                            const groupDelay = groupIndex ? randomBetween(0.16, 0.28) : 0;
                            patternSquares.forEach((square, index) => {
                                if (!square || added.has(square)) return;
                                added.add(square);
                                events.push({
                                    square,
                                    delay: groupDelay + 0.018 + index * patternStep + randomBetween(0, 0.028),
                                    duration: reducedMotion ? randomBetween(500, 650)
                                        : critical ? randomBetween(520, 680)
                                        : low ? randomBetween(620, 780)
                                        : randomBetween(680, 900)
                                });
                            });
                        });
                    } else {
                        const count = roll < patternChance + doubleChance ? 2 : 1;
                        for (let index = 0; index < count; index += 1) {
                            const square = takeNextSquare(state, "glitch", squares);
                            if (!square) continue;
                            events.push({
                                square,
                                delay: randomBetween(0.025, 0.18),
                                duration: reducedMotion ? randomBetween(500, 650)
                                    : critical ? randomBetween(520, 680)
                                    : low ? randomBetween(620, 780)
                                    : randomBetween(680, 940)
                            });
                        }
                    }
                    if (events.length) triggerGlitchBurst(events, cache, state);
                }
                state.nextGlitchAt = now + randomBetween(intervalMin, intervalMax);
            }

            const wait = Math.min(state.nextLightAt, state.nextGlitchAt) - performance.now();
            state.timer = window.setTimeout(loop, Math.max(75, wait));
        };

        state.loop = loop;
        schedulerStates.set(board, state);
        state.timer = window.setTimeout(loop, 240 + Math.random() * 280);
    }

    function clearTileVisuals(board) {
        if (!board) return;
        const classes = [
            "nf-random-flash", "nf-neighbor-flash", "nf-glitch-burst",
            "nf-glitch-corrupt", "nf-glitch-fracture", "nf-glitch-overload", "nf-glitch-echo"
        ];
        const variables = [
            "--nf-event-delay", "--nf-flash-duration", "--nf-neighbor-delay",
            "--nf-neighbor-duration", "--nf-neighbor-strength", "--nf-glitch-delay",
            "--nf-glitch-duration", "--nf-glitch-shift-x", "--nf-glitch-shift-y",
            "--nf-glitch-echo-delay", "--nf-glitch-echo-duration",
            "--nf-glitch-echo-strength", "--nf-glitch-echo-cut-x", "--nf-glitch-echo-cut-y"
        ];
        board.querySelectorAll(BOARD_SQUARE_SELECTOR).forEach(square => {
            square.classList.remove(...classes);
            variables.forEach(property => square.style.removeProperty(property));
            activeMainGlitchDeadlines.delete(square);
            activeEchoGlitchDeadlines.delete(square);
            activeRandomLightDeadlines.delete(square);
            activeNeighborLightDeadlines.delete(square);
        });
    }

    function setBlackoutActive(active) {
        tileEffectsPaused = Boolean(active);
        if (tileEffectsPaused) {
            boards.forEach(board => {
                clearTileVisuals(board);
                const state = schedulerStates.get(board);
                if (state) {
                    state.wasVisible = false;
                    state.pendingEchoes.clear();
                    if (state.pendingEchoTimer) {
                        window.clearTimeout(state.pendingEchoTimer);
                        state.pendingEchoTimer = null;
                        state.pendingEchoAt = 0;
                    }
                }
            });
        } else {
            boards.forEach(board => {
                const state = schedulerStates.get(board);
                if (!state) return;
                state.wasVisible = false;
                if (state.timer) window.clearTimeout(state.timer);
                state.timer = window.setTimeout(state.loop, 80);
            });
        }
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
            let boardSquaresChanged = false;
            const isSquareNode = node => node.nodeType === 1 && node.matches?.(BOARD_SQUARE_SELECTOR);
            records.forEach(record => {
                // Map barriers and other board overlays are not square-grid changes.
                if (record.target !== board) return;
                for (const node of record.addedNodes) {
                    if (isSquareNode(node)) { boardSquaresChanged = true; break; }
                }
                if (!boardSquaresChanged) {
                    for (const node of record.removedNodes) {
                        if (isSquareNode(node)) { boardSquaresChanged = true; break; }
                    }
                }
            });
            if (!boardSquaresChanged) return;

            const previous = squareCache.get(board);
            const currentSquares = Array.from(board.querySelectorAll(BOARD_SQUARE_SELECTOR));
            if (previous && previous.squares.length === currentSquares.length &&
                previous.squares.every((square, index) => square === currentSquares[index])) return;

            const cache = cacheBoardSquares(board, currentSquares);
            cache.squares.forEach(decorateSquare);
        });
        observer.observe(board, { childList: true });
    }

    buildAmbientField(document.getElementById("main-menu"), "menu");
    boards.forEach(decorateBoard);

    window.NULLFIELD_FIELD_EFFECTS = Object.freeze({ decorateSquare, decorateBoard, setBlackoutActive });
})();
