/* =========================================================
   NULLFIELD - MOVING MAP BARRIERS
   Six fixed non-occupying walls placed between board squares.
   The walls keep the original collision and relocation rules.
   ========================================================= */
(() => {
    "use strict";

    const BOARD_SIZE = 20;
    const BARRIER_COUNT = 6;
    const MIN_LENGTH = 2;
    const MAX_LENGTH = 8;
    const ORIENTATIONS = ["horizontal", "horizontal", "horizontal", "vertical", "vertical", "vertical"];

    let barriers = [];
    let enabled = true;
    let hasSpawned = false;
    let layer = null;
    let renderTimer = null;
    const impactTimers = new Map();

    const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

    function shuffle(items) {
        const result = items.slice();
        for (let index = result.length - 1; index > 0; index -= 1) {
            const swapIndex = randomInt(0, index);
            [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
        }
        return result;
    }

    function segmentsIntersect(first, second) {
        if (first.orientation === second.orientation) {
            if (first.boundary !== second.boundary) return false;
            const firstEnd = first.start + first.length - 1;
            const secondEnd = second.start + second.length - 1;
            return first.start <= secondEnd && second.start <= firstEnd;
        }

        const horizontal = first.orientation === "horizontal" ? first : second;
        const vertical = first.orientation === "vertical" ? first : second;
        const verticalX = vertical.boundary + 0.5;
        const horizontalY = horizontal.boundary + 0.5;
        const horizontalMinX = horizontal.start - 0.5;
        const horizontalMaxX = horizontal.start + horizontal.length - 0.5;
        const verticalMinY = vertical.start - 0.5;
        const verticalMaxY = vertical.start + vertical.length - 0.5;
        return verticalX >= horizontalMinX && verticalX <= horizontalMaxX &&
            horizontalY >= verticalMinY && horizontalY <= verticalMaxY;
    }

    function isValidCandidate(candidate, selected) {
        if (!Number.isInteger(candidate.length) || candidate.length < MIN_LENGTH || candidate.length > MAX_LENGTH) return false;
        if (!Number.isInteger(candidate.boundary) || candidate.boundary < 0 || candidate.boundary >= BOARD_SIZE - 1) return false;
        if (!Number.isInteger(candidate.start) || candidate.start < 0 || candidate.start + candidate.length > BOARD_SIZE) return false;
        return !selected.some(existing => segmentsIntersect(candidate, existing));
    }

    function makeCandidates(orientation) {
        const candidates = [];
        for (let length = MIN_LENGTH; length <= MAX_LENGTH; length += 1) {
            for (let boundary = 0; boundary < BOARD_SIZE - 1; boundary += 1) {
                for (let start = 0; start <= BOARD_SIZE - length; start += 1) {
                    candidates.push({ orientation, boundary, start, length });
                }
            }
        }
        return shuffle(candidates);
    }

    function generateLayout() {
        const result = [];
        const orientationOrder = shuffle(ORIENTATIONS);
        const candidatePools = {
            horizontal: makeCandidates("horizontal"),
            vertical: makeCandidates("vertical")
        };

        orientationOrder.forEach((orientation, index) => {
            const pool = candidatePools[orientation];
            let placed = null;
            for (const candidate of pool) {
                if (isValidCandidate(candidate, result)) {
                    placed = {
                        id: `map-barrier-${index + 1}`,
                        orientation: candidate.orientation,
                        boundary: candidate.boundary,
                        start: candidate.start,
                        length: candidate.length
                    };
                    break;
                }
            }
            // There are thousands of candidate edges on a 20x20 board. This
            // fallback is a final safety net; it preserves the exact 3+3 split.
            if (!placed) {
                for (let boundary = 0; boundary < BOARD_SIZE - 1 && !placed; boundary += 1) {
                    for (let start = 0; start <= BOARD_SIZE - MIN_LENGTH && !placed; start += 1) {
                        for (let length = MIN_LENGTH; length <= MAX_LENGTH && !placed; length += 1) {
                            const candidate = { orientation, boundary, start, length };
                            if (isValidCandidate(candidate, result)) {
                                placed = { id: `map-barrier-${index + 1}`, ...candidate };
                            }
                        }
                    }
                }
            }
            if (placed) result.push(placed);
        });

        // A valid 20x20 board always has enough free edges for this layout.
        // Never silently return a partial set if an unexpected constraint is added.
        if (result.length !== BARRIER_COUNT) {
            throw new Error("NULLFIELD could not place all six map barriers.");
        }
        return result;
    }

    function cloneState() {
        return barriers.map(barrier => ({ ...barrier }));
    }

    function clearImpactTimers() {
        impactTimers.forEach(timer => window.clearTimeout(timer));
        impactTimers.clear();
    }

    function removeLayer() {
        if (layer?.isConnected) layer.remove();
        layer = null;
        clearImpactTimers();
    }

    function createDecorativeSpan(className, parent) {
        const element = document.createElement("span");
        element.className = className;
        element.setAttribute("aria-hidden", "true");
        parent.appendChild(element);
        return element;
    }

    function createSegmentElement(barrier, index) {
        const element = document.createElement("div");
        element.className = `map-barrier-segment is-${barrier.orientation}`;
        element.dataset.barrierId = barrier.id;
        element.setAttribute("role", "img");
        element.setAttribute("aria-label", `Glitch energy barrier, ${barrier.orientation}, ${barrier.length} squares long`);
        element.style.setProperty("--barrier-phase", `${index * -0.43}s`);
        element.style.setProperty("--barrier-arrival-delay", `${index * 55}ms`);

        // All moving noise is clipped by this inner viewport. End ornaments
        // remain outside it, so the effects can never spill beyond the wall.
        const field = document.createElement("span");
        field.className = "map-barrier-field";
        field.setAttribute("aria-hidden", "true");
        element.appendChild(field);

        createDecorativeSpan("map-barrier-coreline", field);
        const code = createDecorativeSpan("map-barrier-code", field);
        code.textContent = "ERR // 0x00 // NULL";

        for (let fragmentIndex = 0; fragmentIndex < 6; fragmentIndex += 1) {
            createDecorativeSpan(`map-barrier-fragment fragment-${fragmentIndex + 1}`, field);
        }

        ["start", "middle", "end"].forEach(position => {
            createDecorativeSpan(`map-barrier-anchor is-${position}`, field);
        });

        ["start", "end"].forEach(position => {
            createDecorativeSpan(`map-barrier-terminal is-${position}`, element);
        });

        if (barrier.orientation === "horizontal") {
            element.style.left = `${(barrier.start / BOARD_SIZE) * 100}%`;
            element.style.top = `${((barrier.boundary + 1) / BOARD_SIZE) * 100}%`;
            element.style.width = `${(barrier.length / BOARD_SIZE) * 100}%`;
        } else {
            element.style.left = `${((barrier.boundary + 1) / BOARD_SIZE) * 100}%`;
            element.style.top = `${(barrier.start / BOARD_SIZE) * 100}%`;
            element.style.height = `${(barrier.length / BOARD_SIZE) * 100}%`;
        }

        return element;
    }

    function render(board = document.getElementById("chessboard")) {
        if (renderTimer !== null) {
            window.clearTimeout(renderTimer);
            renderTimer = null;
        }
        removeLayer();
        if (!enabled || !board || barriers.length !== BARRIER_COUNT) return null;

        layer = document.createElement("div");
        layer.className = "map-barrier-layer";
        layer.setAttribute("aria-label", "Six movable map barriers");
        layer.setAttribute("aria-hidden", "false");

        barriers.forEach((barrier, index) => {
            layer.appendChild(createSegmentElement(barrier, index));
        });

        board.appendChild(layer);
        return layer;
    }

    function getEdgeBarrier(orientation, boundary, start) {
        return barriers.find(barrier =>
            barrier.orientation === orientation &&
            barrier.boundary === boundary &&
            start >= barrier.start &&
            start < barrier.start + barrier.length
        ) || null;
    }

    // Walk the straight route between square centers and inspect every board
    // edge the route crosses. Diagonal corner crossings inspect both edges.
    function getBlockingEdge(origin, target) {
        if (!enabled || barriers.length !== BARRIER_COUNT || !origin || !target) return null;
        const fromRow = Number(origin.row);
        const fromCol = Number(origin.col);
        const toRow = Number(target.row);
        const toCol = Number(target.col);
        if (![fromRow, fromCol, toRow, toCol].every(Number.isInteger)) return null;
        if (fromRow === toRow && fromCol === toCol) return null;

        const deltaRow = toRow - fromRow;
        const deltaCol = toCol - fromCol;
        const stepRow = Math.sign(deltaRow);
        const stepCol = Math.sign(deltaCol);
        const rowDeltaTime = deltaRow === 0 ? Infinity : 1 / Math.abs(deltaRow);
        const colDeltaTime = deltaCol === 0 ? Infinity : 1 / Math.abs(deltaCol);
        let rowNextTime = deltaRow === 0 ? Infinity : 0.5 / Math.abs(deltaRow);
        let colNextTime = deltaCol === 0 ? Infinity : 0.5 / Math.abs(deltaCol);
        let row = fromRow;
        let col = fromCol;

        while (row !== toRow || col !== toCol) {
            if (rowNextTime < colNextTime) {
                const boundary = Math.min(row, row + stepRow);
                const barrier = getEdgeBarrier("horizontal", boundary, col);
                if (barrier) return { ...barrier, crossedEdge: { orientation: "horizontal", boundary, segment: col } };
                row += stepRow;
                rowNextTime += rowDeltaTime;
            } else if (colNextTime < rowNextTime) {
                const boundary = Math.min(col, col + stepCol);
                const barrier = getEdgeBarrier("vertical", boundary, row);
                if (barrier) return { ...barrier, crossedEdge: { orientation: "vertical", boundary, segment: row } };
                col += stepCol;
                colNextTime += colDeltaTime;
            } else {
                const horizontalBoundary = Math.min(row, row + stepRow);
                const verticalBoundary = Math.min(col, col + stepCol);
                const horizontalBarrier = getEdgeBarrier("horizontal", horizontalBoundary, col);
                if (horizontalBarrier) {
                    return { ...horizontalBarrier, crossedEdge: { orientation: "horizontal", boundary: horizontalBoundary, segment: col } };
                }
                const verticalBarrier = getEdgeBarrier("vertical", verticalBoundary, row);
                if (verticalBarrier) {
                    return { ...verticalBarrier, crossedEdge: { orientation: "vertical", boundary: verticalBoundary, segment: row } };
                }
                row += stepRow;
                col += stepCol;
                rowNextTime += rowDeltaTime;
                colNextTime += colDeltaTime;
            }
        }
        return null;
    }

    function blocksPath(origin, target) {
        return Boolean(getBlockingEdge(origin, target));
    }

    function animateImpact(blockingEdge) {
        if (!blockingEdge || !layer) return false;
        const element = Array.from(layer.children).find(child => child.dataset.barrierId === blockingEdge.id);
        if (!element) return false;
        const previousTimer = impactTimers.get(blockingEdge.id);
        if (previousTimer) window.clearTimeout(previousTimer);
        element.classList.remove("is-impacted");
        void element.offsetWidth;
        element.classList.add("is-impacted");
        const timer = window.setTimeout(() => {
            element.classList.remove("is-impacted");
            impactTimers.delete(blockingEdge.id);
        }, 720);
        impactTimers.set(blockingEdge.id, timer);
        return true;
    }

    function regenerate(cycle = null, visualDelay = 0) {
        barriers = generateLayout();
        hasSpawned = barriers.length === BARRIER_COUNT;
        if (renderTimer !== null) {
            window.clearTimeout(renderTimer);
            renderTimer = null;
        }
        if (visualDelay > 0) {
            removeLayer();
            renderTimer = window.setTimeout(() => {
                renderTimer = null;
                render();
            }, visualDelay);
        } else {
            render();
        }
        window.dispatchEvent(new CustomEvent("nullfield:mapbarrierchanged", {
            detail: { cycle, barriers: cloneState(), count: barriers.length }
        }));
        return cloneState();
    }

    function validateSavedBarriers(saved) {
        // Older saves with four barriers are intentionally upgraded to six.
        if (!Array.isArray(saved) || saved.length !== BARRIER_COUNT) return null;
        const normalized = [];
        for (let index = 0; index < saved.length; index += 1) {
            const source = saved[index];
            if (!source || !["horizontal", "vertical"].includes(source.orientation)) return null;
            const candidate = {
                id: `map-barrier-${index + 1}`,
                orientation: source.orientation,
                boundary: Number(source.boundary),
                start: Number(source.start),
                length: Number(source.length)
            };
            if (!isValidCandidate(candidate, normalized)) return null;
            normalized.push(candidate);
        }
        const horizontalCount = normalized.filter(item => item.orientation === "horizontal").length;
        const verticalCount = normalized.filter(item => item.orientation === "vertical").length;
        return horizontalCount === 3 && verticalCount === 3 ? normalized : null;
    }

    function loadState(saved, options = {}) {
        const { enabled: shouldEnable = true, spawnIfMissing = false } = options;
        const valid = validateSavedBarriers(saved);
        barriers = valid || (spawnIfMissing ? generateLayout() : []);
        hasSpawned = barriers.length === BARRIER_COUNT;
        enabled = Boolean(shouldEnable);
        render();
        return cloneState();
    }

    function reset() {
        barriers = [];
        hasSpawned = false;
        if (renderTimer !== null) {
            window.clearTimeout(renderTimer);
            renderTimer = null;
        }
        removeLayer();
    }

    function setEnabled(value) {
        enabled = Boolean(value);
        render();
        return enabled;
    }

    const api = {
        getState: cloneState,
        loadState,
        reset,
        render,
        regenerate,
        setEnabled,
        blocksPath,
        getBlockingEdge,
        animateImpact,
        isEnabled: () => enabled,
        hasSpawned: () => hasSpawned
    };

    window.NULLFIELD_MAP_BARRIER = api;

    // The first BLACK fourth-turn refresh replaces the opening seal;
    // every later refresh relocates all six movable barriers together.
    window.addEventListener("nullfield:draftrefresh", event => {
        if (!enabled) return;
        const isFirstLayout = !hasSpawned;
        const openingSeal = isFirstLayout
            ? document.querySelector?.("#chessboard .opening-barrier")
            : null;
        regenerate(event.detail?.cycle ?? null, openingSeal ? 960 : 0);
    });

    window.addEventListener("nullfield:reset", reset);
})();
