/* =========================================================
   NULLFIELD - RANDOM ORTHOGONAL MOVING MAP BARRIERS
   Eight non-occupying energy walls. Each wall is one connected
   orthogonal path with 0-4 randomized right-angle bends.
   ========================================================= */
(() => {
    "use strict";

    const BOARD_SIZE = 20;
    const BARRIER_COUNT = 8;
    const MIN_LENGTH = 2;
    const MAX_LENGTH = 9;
    const MAX_TURNS = 4;

    let barriers = [];
    let enabled = true;
    let hasSpawned = false;
    let layer = null;
    let renderTimer = null;
    let moveCycle = 0;
    const impactTimers = new Map();
    let edgeBarrierIndex = new Map();

    const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const randomChoice = items => items[randomInt(0, items.length - 1)];

    function cloneState() {
        return barriers.map(barrier => ({
            id: barrier.id,
            segments: barrier.segments.map(segment => ({ ...segment })),
            turnsUntilMove: barrier.turnsUntilMove
        }));
    }

    function segmentStartEnd(segment) {
        const forward = Number(segment.direction) >= 0;
        if (segment.orientation === "horizontal") {
            const y = segment.boundary + 1;
            return forward
                ? [[segment.start, y], [segment.start + segment.length, y]]
                : [[segment.start + segment.length, y], [segment.start, y]];
        }
        const x = segment.boundary + 1;
        return forward
            ? [[x, segment.start], [x, segment.start + segment.length]]
            : [[x, segment.start + segment.length], [x, segment.start]];
    }

    const edgeKey = (orientation, boundary, start) => `${orientation}:${boundary}:${start}`;
    const vertexKey = (pointOrX, y) => Array.isArray(pointOrX)
        ? `${pointOrX[0]},${pointOrX[1]}`
        : `${pointOrX},${y}`;

    // Build once whenever barrier geometry changes. Movement/attack rays can
    // then check a crossed edge in O(1), instead of scanning all eight paths.
    function rebuildEdgeBarrierIndex() {
        const nextIndex = new Map();
        for (const barrier of barriers) {
            for (const segment of barrier.segments || []) {
                for (let offset = 0; offset < segment.length; offset += 1) {
                    nextIndex.set(edgeKey(segment.orientation, segment.boundary, segment.start + offset), barrier);
                }
            }
        }
        edgeBarrierIndex = nextIndex;
    }

    function geometryKey(barrier) {
        const edges = [];
        for (const segment of barrier.segments || []) {
            for (let offset = 0; offset < segment.length; offset += 1) {
                edges.push(edgeKey(segment.orientation, segment.boundary, segment.start + offset));
            }
        }
        return edges.sort().join("|");
    }

    function addSegmentVertices(segment, vertexSet, shouldCheck = false) {
        const boundaryLine = segment.boundary + 1;
        for (let offset = 0; offset <= segment.length; offset += 1) {
            const x = segment.orientation === "horizontal" ? segment.start + offset : boundaryLine;
            const y = segment.orientation === "horizontal" ? boundaryLine : segment.start + offset;
            const key = vertexKey(x, y);
            if (shouldCheck && vertexSet.has(key)) return true;
            if (!shouldCheck) vertexSet.add(key);
        }
        return false;
    }

    function pathTouchesBarrier(candidate, existing) {
        const occupiedVertices = new Set();
        for (const segment of existing.segments || []) addSegmentVertices(segment, occupiedVertices);
        for (const segment of candidate.segments || []) {
            if (addSegmentVertices(segment, occupiedVertices, true)) return true;
        }
        return false;
    }

    function distributeLength(total, segmentCount) {
        const lengths = Array(segmentCount).fill(1);
        let remaining = total - segmentCount;
        while (remaining > 0) {
            lengths[randomInt(0, segmentCount - 1)] += 1;
            remaining -= 1;
        }
        return lengths;
    }

    function makePathCandidate(id, selected) {
        const turnCount = randomInt(0, MAX_TURNS);
        const segmentCount = turnCount + 1;
        const totalLength = randomInt(Math.max(MIN_LENGTH, segmentCount), MAX_LENGTH);
        const lengths = distributeLength(totalLength, segmentCount);
        const firstDirection = randomChoice([[1, 0], [-1, 0], [0, 1], [0, -1]]);
        const directions = [firstDirection];

        for (let index = 1; index < segmentCount; index += 1) {
            const previous = directions[index - 1];
            directions.push(previous[0] === 0
                ? randomChoice([[1, 0], [-1, 0]])
                : randomChoice([[0, 1], [0, -1]]));
        }

        for (let attempt = 0; attempt < 180; attempt += 1) {
            let x = randomInt(1, BOARD_SIZE - 1);
            let y = randomInt(1, BOARD_SIZE - 1);
            const visited = new Set([vertexKey([x, y])]);
            const segments = [];
            let valid = true;

            for (let segmentIndex = 0; segmentIndex < segmentCount && valid; segmentIndex += 1) {
                const [dx, dy] = directions[segmentIndex];
                const length = lengths[segmentIndex];
                const startX = x;
                const startY = y;
                const proposedX = x + dx * length;
                const proposedY = y + dy * length;

                if (proposedX < 0 || proposedX > BOARD_SIZE || proposedY < 0 || proposedY > BOARD_SIZE) {
                    valid = false;
                    break;
                }
                if (dx !== 0 && (y < 1 || y > BOARD_SIZE - 1)) {
                    valid = false;
                    break;
                }
                if (dy !== 0 && (x < 1 || x > BOARD_SIZE - 1)) {
                    valid = false;
                    break;
                }

                const segment = dx !== 0
                    ? {
                        orientation: "horizontal", boundary: y - 1,
                        start: Math.min(startX, proposedX), length,
                        direction: Math.sign(dx)
                    }
                    : {
                        orientation: "vertical", boundary: x - 1,
                        start: Math.min(startY, proposedY), length,
                        direction: Math.sign(dy)
                    };

                let stepX = x;
                let stepY = y;
                for (let step = 0; step < length; step += 1) {
                    const nextX = stepX + dx;
                    const nextY = stepY + dy;
                    const key = vertexKey([nextX, nextY]);
                    if (visited.has(key)) {
                        valid = false;
                        break;
                    }
                    visited.add(key);
                    stepX = nextX;
                    stepY = nextY;
                }
                if (!valid) break;

                segments.push(segment);
                x = proposedX;
                y = proposedY;
            }

            if (!valid) continue;
            const candidate = { id, segments };
            if (selected.some(existing => pathTouchesBarrier(candidate, existing))) continue;
            return candidate;
        }
        return null;
    }

    function generateLayout() {
        for (let layoutAttempt = 0; layoutAttempt < 40; layoutAttempt += 1) {
            const result = [];
            let failed = false;
            for (let index = 0; index < BARRIER_COUNT; index += 1) {
                const candidate = makePathCandidate(`map-barrier-${index + 1}`, result);
                if (!candidate) {
                    failed = true;
                    break;
                }
                result.push(candidate);
            }
            if (!failed && result.length === BARRIER_COUNT) return result;
        }
        throw new Error("NULLFIELD could not generate eight non-overlapping map barriers.");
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

    // Validate and preserve the ordered endpoints before drawing a path.
    function getPathVertices(barrier) {
        const points = [];
        for (const segment of barrier.segments || []) {
            const [start, end] = segmentStartEnd(segment);
            if (!points.length) {
                points.push(start, end);
                continue;
            }
            const previous = points[points.length - 1];
            if (previous[0] !== start[0] || previous[1] !== start[1]) return null;
            points.push(end);
        }
        return points.length >= 2 ? points : null;
    }

    function createDecorativeSpan(className, parent) {
        const element = document.createElement("span");
        element.className = className;
        element.setAttribute("aria-hidden", "true");
        parent.appendChild(element);
        return element;
    }

    // Keep the original glitch-barrier construction: clipped animated field,
    // scan rails, corrupted code, pixel fragments, anchors and terminal seals.
    function createBarrierSegmentElement(barrier, segment, barrierIndex, segmentIndex) {
        const element = document.createElement("div");
        element.className = `map-barrier-segment is-${segment.orientation}`;
        element.dataset.barrierId = barrier.id;
        element.dataset.segmentIndex = String(segmentIndex);
        element.setAttribute("aria-hidden", "true");
        element.style.setProperty("--barrier-phase", `${barrierIndex * -0.43 + segmentIndex * -0.17}s`);
        element.style.setProperty("--barrier-arrival-delay", `${barrierIndex * 55 + segmentIndex * 28}ms`);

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

        const lastSegmentIndex = barrier.segments.length - 1;
        const forward = Number(segment.direction) >= 0;
        if (segmentIndex === 0) {
            createDecorativeSpan(`map-barrier-anchor is-${forward ? "start" : "end"}`, field);
        }
        createDecorativeSpan("map-barrier-anchor is-middle", field);
        if (segmentIndex === lastSegmentIndex) {
            createDecorativeSpan(`map-barrier-anchor is-${forward ? "end" : "start"}`, field);
        }

        if (segmentIndex === 0) {
            createDecorativeSpan(`map-barrier-terminal is-${forward ? "start" : "end"}`, element);
        }
        if (segmentIndex === lastSegmentIndex) {
            createDecorativeSpan(`map-barrier-terminal is-${forward ? "end" : "start"}`, element);
        }

        if (segment.orientation === "horizontal") {
            element.style.left = `${(segment.start / BOARD_SIZE) * 100}%`;
            element.style.top = `${((segment.boundary + 1) / BOARD_SIZE) * 100}%`;
            element.style.width = `${(segment.length / BOARD_SIZE) * 100}%`;
        } else {
            element.style.left = `${((segment.boundary + 1) / BOARD_SIZE) * 100}%`;
            element.style.top = `${(segment.start / BOARD_SIZE) * 100}%`;
            element.style.height = `${(segment.length / BOARD_SIZE) * 100}%`;
        }

        return element;
    }

    function createBarrierCorner(point, barrierIndex, cornerIndex) {
        const corner = document.createElement("span");
        corner.className = "map-barrier-corner";
        corner.setAttribute("aria-hidden", "true");
        corner.style.left = `${(point[0] / BOARD_SIZE) * 100}%`;
        corner.style.top = `${(point[1] / BOARD_SIZE) * 100}%`;
        corner.style.setProperty("--barrier-phase", `${barrierIndex * -0.43 + cornerIndex * -0.21}s`);
        return corner;
    }

    // The legacy visual was designed for straight pieces. Render each straight
    // run of a modern path with that exact visual, then cap each 90-degree join
    // with a small energy node so the connected wall reads as one continuous path.
    function createBarrierElement(barrier, index) {
        const element = document.createElement("div");
        element.className = "map-barrier-path";
        element.dataset.barrierId = barrier.id;
        element.setAttribute("role", "img");
        element.setAttribute("aria-label", `Glitch energy barrier with ${barrier.segments.length - 1} right-angle bends`);

        const points = getPathVertices(barrier);
        if (!points) {
            // Never draw a malformed path with accidental diagonal connectors.
            return element;
        }

        barrier.segments.forEach((segment, segmentIndex) => {
            element.appendChild(createBarrierSegmentElement(barrier, segment, index, segmentIndex));
        });

        for (let pointIndex = 1; pointIndex < points.length - 1; pointIndex += 1) {
            const before = points[pointIndex - 1];
            const current = points[pointIndex];
            const after = points[pointIndex + 1];
            const beforeHorizontal = before[1] === current[1];
            const afterHorizontal = current[1] === after[1];
            if (beforeHorizontal !== afterHorizontal) {
                element.appendChild(createBarrierCorner(current, index, pointIndex));
            }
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
        layer.setAttribute("aria-label", "Eight movable map barriers");
        layer.setAttribute("aria-hidden", "false");
        barriers.forEach((barrier, index) => layer.appendChild(createBarrierElement(barrier, index)));
        board.appendChild(layer);
        return layer;
    }

    // Replace only the wall that actually changed. Rebuilding the whole layer
    // would restart the visual effects on all seven stationary barriers.
    function renderBarrier(barrierId) {
        if (!enabled) return null;
        const board = document.getElementById("chessboard");
        if (!board) return null;
        if (!layer?.isConnected) return render(board);

        const index = barriers.findIndex(barrier => barrier.id === barrierId);
        if (index < 0) return null;
        const previous = Array.from(layer.children).find(element => element.dataset.barrierId === barrierId);
        const replacement = createBarrierElement(barriers[index], index);
        if (previous) layer.replaceChild(replacement, previous);
        else layer.appendChild(replacement);
        return replacement;
    }

    // Render caller-owned barrier geometry on a secondary board (TEST SPACE).
    // The live-match layer and its collision index remain completely untouched.
    function renderCustomForBoard(targetBoard, customBarriers, className = "test-space-map-barrier-layer") {
        if (!targetBoard) return null;
        targetBoard.querySelector(":scope > ." + className)?.remove();
        if (!Array.isArray(customBarriers) || !customBarriers.length) return null;

        const customLayer = document.createElement("div");
        customLayer.className = `map-barrier-layer ${className}`;
        customLayer.setAttribute("aria-label", "Custom TEST SPACE map barriers");
        customLayer.setAttribute("aria-hidden", "true");
        customBarriers.forEach((barrier, index) => {
            if (!barrier || !Array.isArray(barrier.segments) || !barrier.segments.length) return;
            customLayer.appendChild(createBarrierElement(barrier, index));
        });
        if (!customLayer.childElementCount) return null;
        targetBoard.appendChild(customLayer);
        return customLayer;
    }

    function getEdgeBarrier(orientation, boundary, start) {
        return edgeBarrierIndex.get(edgeKey(orientation, boundary, start)) || null;
    }

    // Traverse every square edge crossed by the straight movement ray.
    // At diagonal corner crossings, both adjacent edges are checked.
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
                if (horizontalBarrier) return { ...horizontalBarrier, crossedEdge: { orientation: "horizontal", boundary: horizontalBoundary, segment: col } };
                const verticalBarrier = getEdgeBarrier("vertical", verticalBoundary, row);
                if (verticalBarrier) return { ...verticalBarrier, crossedEdge: { orientation: "vertical", boundary: verticalBoundary, segment: row } };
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

    function getNearestMoveCounter() {
        if (!hasSpawned || !barriers.length) return null;
        return Math.min(...barriers.map(barrier => Number(barrier.turnsUntilMove) || 1));
    }

    function serializeState() {
        return {
            version: 3,
            barriers: cloneState(),
            // Distinguish a deliberately cleared field from barriers not yet spawned.
            cleared: hasSpawned && barriers.length === 0,
            // Retain the old field for compatibility with older save readers.
            // Each barrier's own turnsUntilMove is authoritative in v3.
            turnsUntilMove: getNearestMoveCounter()
        };
    }

    function regenerate(cycle = null, visualDelay = 0, reason = "relocation") {
        barriers = generateLayout().map(barrier => ({
            ...barrier,
            turnsUntilMove: randomInt(1, 4)
        }));
        hasSpawned = barriers.length === BARRIER_COUNT;
        rebuildEdgeBarrierIndex();
        moveCycle += 1;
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
            detail: {
                cycle,
                moveCycle,
                reason,
                turnsUntilMove: getNearestMoveCounter(),
                barriers: cloneState(),
                count: barriers.length,
                movedBarrierIds: barriers.map(barrier => barrier.id)
            }
        }));
        return cloneState();
    }

    // Relocate one wall without changing the other seven. Candidate generation
    // receives the current seven paths so the new wall cannot overlap them.
    function relocateBarrier(index) {
        const current = barriers[index];
        if (!current) return false;

        const otherBarriers = barriers.filter((_, otherIndex) => otherIndex !== index);
        let candidate = null;
        for (let attempt = 0; attempt < 12 && !candidate; attempt += 1) {
            const proposed = makePathCandidate(current.id, otherBarriers);
            if (proposed && geometryKey(proposed) !== geometryKey(current)) {
                candidate = proposed;
            }
        }

        if (!candidate) {
            // Keep the existing valid path and retry soon if the board is too
            // constrained to find a fresh non-overlapping route this turn.
            current.turnsUntilMove = 1;
            return false;
        }

        barriers[index] = {
            ...candidate,
            turnsUntilMove: randomInt(1, 4)
        };
        rebuildEdgeBarrierIndex();
        return true;
    }

    function advanceIndependentTimers() {
        if (!enabled || !hasSpawned || barriers.length !== BARRIER_COUNT) return [];

        const movedBarrierIds = [];
        for (let index = 0; index < barriers.length; index += 1) {
            const barrier = barriers[index];
            const remaining = Number.isInteger(barrier.turnsUntilMove)
                ? barrier.turnsUntilMove
                : randomInt(1, 4);
            barrier.turnsUntilMove = Math.max(0, remaining - 1);
            if (barrier.turnsUntilMove > 0) continue;
            if (relocateBarrier(index)) movedBarrierIds.push(barriers[index].id);
        }

        if (movedBarrierIds.length) {
            moveCycle += 1;
            movedBarrierIds.forEach(renderBarrier);
            window.dispatchEvent(new CustomEvent("nullfield:mapbarrierchanged", {
                detail: {
                    cycle: null,
                    moveCycle,
                    reason: "independent-barrier-relocation",
                    turnsUntilMove: getNearestMoveCounter(),
                    barriers: cloneState(),
                    count: barriers.length,
                    movedBarrierIds
                }
            }));
        }

        return movedBarrierIds;
    }

    function validateSavedBarriers(saved) {
        const sourceList = Array.isArray(saved) ? saved : saved?.barriers;
        if (!Array.isArray(sourceList) || sourceList.length !== BARRIER_COUNT) return null;
        const normalized = [];

        for (let index = 0; index < sourceList.length; index += 1) {
            const source = sourceList[index];
            if (!source) return null;
            const rawSegments = Array.isArray(source.segments) ? source.segments : [source];
            if (!rawSegments.length || rawSegments.length > MAX_TURNS + 1) return null;
            const segments = [];

            for (const raw of rawSegments) {
                if (!raw || !["horizontal", "vertical"].includes(raw.orientation)) return null;
                const segment = {
                    orientation: raw.orientation,
                    boundary: Number(raw.boundary),
                    start: Number(raw.start),
                    length: Number(raw.length),
                    direction: Number(raw.direction) < 0 ? -1 : 1
                };
                if (!Number.isInteger(segment.boundary) || !Number.isInteger(segment.start) ||
                    !Number.isInteger(segment.length) || segment.length < 1 || segment.length > MAX_LENGTH) return null;
                if (segment.boundary < 0 || segment.boundary >= BOARD_SIZE - 1 ||
                    segment.start < 0 || segment.start + segment.length > BOARD_SIZE) return null;
                if (segments.length && segments[segments.length - 1].orientation === segment.orientation) return null;
                segments.push(segment);
            }
            const totalLength = segments.reduce((sum, segment) => sum + segment.length, 0);
            if (totalLength > MAX_LENGTH) return null;

            const savedCounter = Number(source.turnsUntilMove);
            const candidate = {
                id: `map-barrier-${index + 1}`,
                segments,
                turnsUntilMove: Number.isInteger(savedCounter) && savedCounter >= 1 && savedCounter <= 4
                    ? savedCounter
                    : null
            };
            const points = [];
            for (const segment of segments) {
                const [start, end] = segmentStartEnd(segment);
                if (!points.length) points.push(start);
                else if (vertexKey(points[points.length - 1]) !== vertexKey(start)) return null;
                points.push(end);
            }
            if (new Set(points.map(vertexKey)).size !== points.length) return null;
            if (normalized.some(existing => pathTouchesBarrier(candidate, existing))) return null;
            normalized.push(candidate);
        }
        return normalized;
    }

    function loadState(saved, options = {}) {
        const { enabled: shouldEnable = true, spawnIfMissing = false } = options;
        const explicitlyCleared = !Array.isArray(saved) && saved?.cleared === true;
        const valid = validateSavedBarriers(saved);
        barriers = valid || (explicitlyCleared ? [] : (spawnIfMissing ? generateLayout() : []));
        hasSpawned = explicitlyCleared || barriers.length === BARRIER_COUNT;
        if (hasSpawned) {
            barriers = barriers.map(barrier => ({
                ...barrier,
                turnsUntilMove: Number.isInteger(barrier.turnsUntilMove)
                    ? barrier.turnsUntilMove
                    : randomInt(1, 4)
            }));
        }
        rebuildEdgeBarrierIndex();
        enabled = Boolean(shouldEnable);
        render();
        return serializeState();
    }

    function reset() {
        barriers = [];
        edgeBarrierIndex = new Map();
        hasSpawned = false;
        moveCycle = 0;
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

    // Permanently clear every map barrier for the current match. Keeping
    // hasSpawned=true prevents later draft refreshes from silently recreating them.
    function clearAll() {
        barriers = [];
        edgeBarrierIndex = new Map();
        hasSpawned = true;
        moveCycle += 1;
        if (renderTimer !== null) {
            window.clearTimeout(renderTimer);
            renderTimer = null;
        }
        for (const timer of impactTimers.values()) window.clearTimeout(timer);
        impactTimers.clear();
        removeLayer();
        window.dispatchEvent(new CustomEvent("nullfield:mapbarrierchanged", {
            detail: {
                cycle: null,
                moveCycle,
                reason: "manual-clear-all",
                turnsUntilMove: null,
                barriers: [],
                count: 0,
                movedBarrierIds: []
            }
        }));
        return true;
    }

    const api = {
        getState: serializeState,
        loadState,
        reset,
        render,
        regenerate,
        clearAll,
        setEnabled,
        blocksPath,
        getBlockingEdge,
        animateImpact,
        isEnabled: () => enabled,
        hasSpawned: () => hasSpawned,
        getTurnsUntilMove: getNearestMoveCounter,
        advanceIndependentTimers,
        renderCustomForBoard
    };

    window.NULLFIELD_MAP_BARRIER = api;

    // Generate the first random wall set when the opening seal is removed.
    // Subsequent wall movements use one independent 1-4 turn timer per barrier.
    window.addEventListener("nullfield:draftrefresh", event => {
        if (!enabled || hasSpawned) return;
        const openingSeal = document.querySelector?.("#chessboard .opening-barrier");
        regenerate(event.detail?.cycle ?? null, openingSeal ? 960 : 0, "initial-layout");
    });

    window.addEventListener("nullfield:turnchange", event => {
        if (event.detail?.incomeTeam !== "WHITE" && event.detail?.incomeTeam !== "BLACK") return;
        advanceIndependentTimers();
    });

    window.addEventListener("nullfield:reset", reset);
})();
