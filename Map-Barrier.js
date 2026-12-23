/* =========================================
   NULLFIELD - MAP BARRIERS
   Four temporary, non-occupying walls placed between board squares.
   Two horizontal + two vertical barriers, each 2-8 edges long.
   ========================================= */
(() => {
    "use strict";

    const BOARD_SIZE = 20;
        const MIN_LENGTH = 2;
    const MAX_LENGTH = 8;

    let barriers = [];
    let enabled = true;
    let hasSpawned = false;
    let layer = null;
    let renderTimer = null;
    let impactTimers = new Map();

    const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

    function shuffle(items) {
        const result = items.slice();
        for (let index = result.length - 1; index > 0; index -= 1) {
            const swapIndex = randomInt(0, index);
            [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
        }
        return result;
    }

    function getBarrierEdges(barrier) {
        const edges = [];
        for (let offset = 0; offset < barrier.length; offset += 1) {
            if (barrier.orientation === "horizontal") {
                // The wall is between rows boundary and boundary + 1, beside each column.
                edges.push(`h:${barrier.boundary}:${barrier.start + offset}`);
            } else {
                // The wall is between columns boundary and boundary + 1, beside each row.
                edges.push(`v:${barrier.boundary}:${barrier.start + offset}`);
            }
        }
        return edges;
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

    function generateLayout() {
        const result = [];
        // Keep the layout varied while balancing both orientations.
        const totalCount = randomInt(4, 6);
        const orientations = shuffle(
            Array.from({ length: totalCount }, (_, index) =>
                index % 2 === 0 ? "horizontal" : "vertical"
            )
        );

        orientations.forEach((orientation, index) => {
            let placed = null;
            for (let attempt = 0; attempt < 600 && !placed; attempt += 1) {
                const length = randomInt(MIN_LENGTH, MAX_LENGTH);
                const candidate = {
                    id: `map-barrier-${index + 1}`,
                    orientation,
                    boundary: randomInt(0, BOARD_SIZE - 2),
                    start: randomInt(0, BOARD_SIZE - length),
                    length
                };
                if (isValidCandidate(candidate, result)) placed = candidate;
            }

            // The board has ample free edges, so this fallback is only a guard
            // against an unusually unlucky sequence of random placements.
            if (!placed) {
                for (let boundary = 1; boundary < BOARD_SIZE - 1 && !placed; boundary += 1) {
                    for (let start = 0; start <= BOARD_SIZE - MIN_LENGTH && !placed; start += 1) {
                        const candidate = {
                            id: `map-barrier-${index + 1}`,
                            orientation,
                            boundary,
                            start,
                            length: MIN_LENGTH
                        };
                        if (isValidCandidate(candidate, result)) placed = candidate;
                    }
                }
            }

            if (placed) result.push(placed);
        });

        return result;
    }

    function cloneState() {
        return barriers.map(barrier => ({ ...barrier }));
    }

    function removeLayer() {
        if (layer?.isConnected) layer.remove();
        layer = null;
        impactTimers.forEach(timer => window.clearTimeout(timer));
        impactTimers.clear();
    }

    function createSegmentElement(barrier) {
        const element = document.createElement("div");
        element.className = `map-barrier-segment is-${barrier.orientation}`;
        element.dataset.barrierId = barrier.id;
        element.setAttribute("role", "img");
        element.setAttribute("aria-label", `Map barrier, ${barrier.orientation}, ${barrier.length} squares long`);

        const beam = document.createElement("span");
        beam.className = "map-barrier-beam";
        beam.setAttribute("aria-hidden", "true");
        element.appendChild(beam);

        ["start", "middle", "end"].forEach(position => {
            const node = document.createElement("span");
            node.className = `map-barrier-node is-${position}`;
            node.setAttribute("aria-hidden", "true");
            element.appendChild(node);
        });

        // Distinct terminal ornaments make both ends of each barrier readable.
        ["start", "end"].forEach(position => {
            const cap = document.createElement("span");
            cap.className = `map-barrier-cap is-${position}`;
            cap.setAttribute("aria-hidden", "true");
            element.appendChild(cap);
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
        if (!enabled || !board || barriers.length === 0) return null;

        layer = document.createElement("div");
        layer.className = "map-barrier-layer";
        layer.setAttribute("aria-label", `${barriers.length} movable map barriers`);
        layer.setAttribute("aria-hidden", "false");

        barriers.forEach((barrier, index) => {
            const element = createSegmentElement(barrier);
            element.style.setProperty("--map-barrier-delay", `${index * 75}ms`);
            layer.appendChild(element);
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
    // edge the route crosses. Diagonal corner crossings check both adjoining edges.
    function getBlockingEdge(origin, target) {
        if (!enabled || barriers.length === 0 || !origin || !target) return null;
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
                const barrier = getEdgeBarrier("horizontal", Math.min(row, row + stepRow), col);
                if (barrier) return { ...barrier, crossedEdge: { orientation: "horizontal", boundary: Math.min(row, row + stepRow), segment: col } };
                row += stepRow;
                rowNextTime += rowDeltaTime;
            } else if (colNextTime < rowNextTime) {
                const barrier = getEdgeBarrier("vertical", Math.min(col, col + stepCol), row);
                if (barrier) return { ...barrier, crossedEdge: { orientation: "vertical", boundary: Math.min(col, col + stepCol), segment: row } };
                col += stepCol;
                colNextTime += colDeltaTime;
            } else {
                // A perfect diagonal crosses a grid vertex. Treat either
                // adjoining wall edge as a blocked diagonal passage.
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
        const element = layer.querySelector(`[data-barrier-id="${blockingEdge.id}"]`);
        if (!element) return false;
        const previousTimer = impactTimers.get(blockingEdge.id);
        if (previousTimer) window.clearTimeout(previousTimer);
        element.classList.remove("is-impacted");
        void element.offsetWidth;
        element.classList.add("is-impacted");
        const timer = window.setTimeout(() => {
            element.classList.remove("is-impacted");
            impactTimers.delete(blockingEdge.id);
        }, 650);
        impactTimers.set(blockingEdge.id, timer);
        return true;
    }

    function regenerate(cycle = null, visualDelay = 0) {
        barriers = generateLayout();
        hasSpawned = barriers.length > 0;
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
        if (!Array.isArray(saved) || saved.length < 1 || saved.length > 6) return null;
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
        return Math.abs(horizontalCount - verticalCount) <= 1 ? normalized : null;
    }

    function loadState(saved, options = {}) {
        const { enabled: shouldEnable = true, spawnIfMissing = false } = options;
        const valid = validateSavedBarriers(saved);
        barriers = valid || (spawnIfMissing ? generateLayout() : []);
        hasSpawned = barriers.length > 0;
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

    // draft.js emits this event only when BLACK completes its fourth turn.
    // The first refresh replaces the opening seal with the four map barriers;
    // every later refresh relocates all movable barriers together.
    window.addEventListener("nullfield:draftrefresh", event => {
        if (!enabled) return;
        const isFirstLayout = !hasSpawned;
        const openingSeal = isFirstLayout
            ? document.querySelector?.("#chessboard .opening-barrier")
            : null;
        // On the first refresh, let the opening seal finish collapsing before
        // the new walls become visible. Their collision rules activate now.
        regenerate(event.detail?.cycle ?? null, openingSeal ? 960 : 0);
    });

    window.addEventListener("nullfield:reset", reset);
})();
