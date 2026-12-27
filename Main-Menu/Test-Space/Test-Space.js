/* =========================================
   NULLFIELD - TEST SPACE
   Free placement, range inspection, custom field barriers and anomaly previews.
   ========================================= */
(() => {
    "use strict";

    const BOARD_SIZE = 20;
    const MAX_MAP_BARRIERS = 8;
    const MAX_MAP_LENGTH = 9;
    const MAX_TURNS = 4;
    const registry = window.NULLFIELD_PIECES || {};
    const pieces = Object.values(registry);
    const pieceById = new Map(pieces.map(piece => [piece.id, piece]));
    const view = document.getElementById("test-space-view");
    const openButton = document.getElementById("test-space-button");
    const backButton = document.getElementById("test-space-back-button");
    const board = document.getElementById("test-space-board");
    const list = document.getElementById("test-space-piece-list");
    const status = document.getElementById("test-space-status");
    const count = document.getElementById("test-space-piece-count");
    const selectedName = document.getElementById("test-space-selected-name");
    const selectedHint = document.getElementById("test-space-selected-hint");
    const placeButton = document.getElementById("test-space-place-mode");
    const eraseButton = document.getElementById("test-space-erase-mode");
    const clearButton = document.getElementById("test-space-clear-button");
    const barrierTypeButtons = [...document.querySelectorAll("[data-test-barrier-type]")];
    const barrierDrawButton = document.getElementById("test-space-barrier-draw");
    const barrierUndoButton = document.getElementById("test-space-barrier-undo");
    const barrierSummonButton = document.getElementById("test-space-barrier-summon");
    const barrierHint = document.getElementById("test-space-barrier-hint");
    const openingClearButton = document.getElementById("test-space-opening-clear");
    const mapClearButton = document.getElementById("test-space-map-clear");
    const mapWallCount = document.getElementById("test-space-map-wall-count");
    const fogButton = document.getElementById("test-space-fog-button");
    const blackoutButton = document.getElementById("test-space-blackout-button");
    const nullZoneButton = document.getElementById("test-space-null-zone-button");
    const teamButtons = [...document.querySelectorAll("[data-test-team]")];
    const markerButtons = [...document.querySelectorAll("[data-test-marker]")];

    if (!view || !openButton || !backButton || !board || !list || !pieces.length) return;

    const state = {
        units: [],
        unitIndex: new Map(),
        unitById: new Map(),
        unitRevision: 0,
        cachedRanges: null,
        markers: new Map(),
        selectedPiece: pieces[0],
        selectedUnitId: null,
        team: "WHITE",
        mode: "place",
        markerType: "move",
        barrierType: "opening",
        draftPoints: [],
        openingBarrier: {
            id: "test-opening-barrier",
            segments: [{ orientation: "horizontal", boundary: 9, start: 0, length: 20, direction: 1 }]
        },
        mapBarriers: [],
        nextBarrierId: 1,
        nextId: 1,
        anomaly: null,
        anomalyTitleTimer: null,
        anomalyTitle: null,
        fogAtmosphere: null,
        fogBoardHaze: null,
        blackoutOverlay: null,
        blackoutVignette: null,
        nullZoneFrame: null,
        nullZoneCenterMode: false,
        nullZoneCenter: null,
        nullZoneScreenGlitch: null,
        vertexLayer: null,
        draftSvg: null
    };

    const boardSquares = [];
    const pieceImages = new WeakMap();
    const inBounds = (row, col) => Number.isInteger(row) && Number.isInteger(col) &&
        row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
    const positionKey = (row, col) => row * BOARD_SIZE + col;
    const coordinate = (row, col) => `${String.fromCharCode(65 + col)}${BOARD_SIZE - row}`;
    const unitAt = (row, col) => state.unitIndex.get(positionKey(row, col)) || null;
    const pieceForUnit = unit => unit ? pieceById.get(unit.pieceId) || null : null;

    function setStatus(message) {
        if (status) status.textContent = message;
    }

    function setBarrierHint(message) {
        if (barrierHint) barrierHint.textContent = message;
    }

    function rebuildUnitIndex() {
        const nextIndex = new Map();
        const nextById = new Map();
        for (const unit of state.units) {
            nextIndex.set(positionKey(unit.row, unit.col), unit);
            nextById.set(unit.id, unit);
        }
        state.unitIndex = nextIndex;
        state.unitById = nextById;
        state.unitRevision += 1;
        state.cachedRanges = null;
    }

    function markerLabel(type) {
        return type === "attack" ? "ATTACK" : type === "both" ? "BOTH" : "MOVE";
    }

    function updateCount() {
        count.textContent = `${state.units.length} ${state.units.length === 1 ? "UNIT" : "UNITS"} · ${state.markers.size} MARKS`;
        if (mapWallCount) mapWallCount.textContent = `${state.mapBarriers.length}/${MAX_MAP_BARRIERS}`;
    }

    function updateBarrierControls() {
        barrierTypeButtons.forEach(button => {
            button.setAttribute("aria-pressed", String(button.dataset.testBarrierType === state.barrierType));
        });
        if (barrierUndoButton) barrierUndoButton.disabled = state.mode !== "barrier" || state.draftPoints.length === 0;
        if (barrierSummonButton) barrierSummonButton.disabled = state.mode !== "barrier" || state.draftPoints.length < 2;
        if (barrierDrawButton) barrierDrawButton.setAttribute("aria-pressed", String(state.mode === "barrier"));
        if (openingClearButton) openingClearButton.disabled = !state.openingBarrier;
        if (mapClearButton) mapClearButton.disabled = state.mapBarriers.length === 0;
        if (fogButton) fogButton.setAttribute("aria-pressed", String(state.anomaly === "fog"));
        if (blackoutButton) blackoutButton.setAttribute("aria-pressed", String(state.anomaly === "blackout"));
        if (nullZoneButton) nullZoneButton.setAttribute("aria-pressed", String(state.anomaly === "null-zone"));
    }

    function setMode(mode) {
        state.mode = mode;
        placeButton?.setAttribute("aria-pressed", String(mode === "place"));
        eraseButton?.setAttribute("aria-pressed", String(mode === "erase"));
        markerButtons.forEach(button => {
            button.setAttribute("aria-pressed", String(mode === "mark" && button.dataset.testMarker === state.markerType));
        });
        board.classList.toggle("is-erasing", mode === "erase");
        board.classList.toggle("is-marking", mode === "mark");
        board.classList.toggle("is-barrier-editing", mode === "barrier");
        if (mode === "barrier") ensureVertexLayer();
        else removeVertexLayer();

        if (mode === "erase") {
            selectedHint.textContent = "Click a unit or marker to erase it.";
            setStatus("ERASE MODE · Click a square to remove its unit and/or marker.");
        } else if (mode === "mark") {
            selectedHint.textContent = `${markerLabel(state.markerType)} marker · Click a square to place it; click the same marker again to remove it.`;
            setStatus(`MARK MODE · ${markerLabel(state.markerType)} marker selected. Click a square to place it.`);
        } else if (mode === "barrier") {
            selectedHint.textContent = "Select board intersections to draw a connected barrier path.";
            setStatus(`BARRIER EDITOR · Draw ${state.barrierType === "opening" ? "an opening seal" : "a map barrier"} by selecting intersections.`);
        } else {
            selectedHint.textContent = state.selectedPiece
                ? "Click an empty square to place. Select a placed unit to inspect its range."
                : "Select a unit from the list to place it.";
            setStatus(state.selectedPiece
                ? `PLACE MODE · ${state.selectedPiece.name} (${state.team}) is ready to place.`
                : "Select a unit from the list to place it.");
        }
        updateBarrierControls();
        renderBoard();
    }

    function selectMarker(type) {
        if (!["move", "attack", "both"].includes(type)) return;
        state.markerType = type;
        state.selectedUnitId = null;
        setMode("mark");
        selectedName.textContent = `${markerLabel(type)} MARKER`;
        selectedHint.textContent = "Click a square to place the marker. Click the same marker again to remove it.";
    }

    function selectPiece(piece) {
        state.selectedPiece = piece;
        state.selectedUnitId = null;
        setMode("place");
        renderPieceList();
        selectedName.textContent = piece.name;
        selectedHint.textContent = "Click an empty square to place. Select a placed unit to inspect its range.";
        setStatus(`PLACE MODE · ${piece.name} (${state.team}) is ready to place.`);
    }

    function selectTeam(team) {
        state.team = team;
        teamButtons.forEach(button => {
            button.setAttribute("aria-pressed", String(button.dataset.testTeam === team));
        });
        renderPieceList();
        if (state.mode === "place" && state.selectedPiece) {
            setStatus(`PLACE MODE · ${state.selectedPiece.name} (${team}) is ready to place.`);
        }
    }

    function renderPieceList() {
        const fragment = document.createDocumentFragment();
        pieces.forEach(piece => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "test-space-piece-option";
            button.setAttribute("aria-pressed", String(piece === state.selectedPiece && state.mode === "place"));
            button.setAttribute("aria-label", `Select ${piece.name}`);

            const image = document.createElement("img");
            image.src = piece.images?.[state.team] || "";
            image.alt = "";
            image.draggable = false;

            const name = document.createElement("span");
            name.textContent = piece.name;
            button.append(image, name);
            button.addEventListener("click", () => selectPiece(piece));
            fragment.appendChild(button);
        });
        list.replaceChildren(fragment);
    }

    function normalizeTargets(result) {
        const targets = new Set();
        if (!Array.isArray(result)) return targets;
        for (const position of result) {
            if (inBounds(position?.row, position?.col)) {
                targets.add(positionKey(position.row, position.col));
            }
        }
        return targets;
    }

    function getSelectedRanges() {
        if (state.cachedRanges && state.cachedRanges.unitId === state.selectedUnitId &&
            state.cachedRanges.revision === state.unitRevision) return state.cachedRanges.ranges;

        const unit = state.unitById.get(state.selectedUnitId) || null;
        const piece = pieceForUnit(unit);
        if (!unit || !piece) {
            const empty = { moves: new Set(), attacks: new Set(), previews: new Set() };
            state.cachedRanges = { unitId: state.selectedUnitId, revision: state.unitRevision, ranges: empty };
            return empty;
        }

        const safeGetUnitAt = (row, col) => unitAt(row, col);
        let moveResult = [];
        let attackResult = [];
        try {
            if (typeof piece.getMoveTargets === "function") {
                moveResult = piece.getMoveTargets.call(piece, unit.row, unit.col, safeGetUnitAt, unit);
            }
            if (typeof piece.getAttackTargets === "function") {
                attackResult = piece.getAttackTargets.call(piece, unit.row, unit.col, safeGetUnitAt, unit);
            }
        } catch (error) {
            console.warn(`TEST SPACE: Could not calculate range for ${piece.name}.`, error);
        }

        const moveTargets = normalizeTargets(moveResult);
        const attackTargets = normalizeTargets(attackResult);
        const moves = new Set();
        const attacks = new Set();
        const previews = new Set();

        moveTargets.forEach(key => {
            const row = Math.floor(key / BOARD_SIZE);
            const col = key % BOARD_SIZE;
            const occupant = unitAt(row, col);
            if (!occupant) moves.add(key);
            else if (occupant.team !== unit.team && attackTargets.has(key)) {
                moves.add(key);
                attacks.add(key);
            }
        });

        attackTargets.forEach(key => {
            const row = Math.floor(key / BOARD_SIZE);
            const col = key % BOARD_SIZE;
            const occupant = unitAt(row, col);
            if (!occupant) {
                if (!moves.has(key)) previews.add(key);
            } else if (occupant.team !== unit.team) attacks.add(key);
        });

        const ranges = { moves, attacks, previews };
        state.cachedRanges = { unitId: state.selectedUnitId, revision: state.unitRevision, ranges };
        return ranges;
    }

    function syncSquarePieceImage(square, unit) {
        const previousId = square.dataset.testUnitId || "";
        const nextId = unit ? String(unit.id) : "";
        if (previousId === nextId) return;

        const previousImage = pieceImages.get(square);
        if (previousImage) previousImage.remove();
        pieceImages.delete(square);
        square.dataset.testUnitId = nextId;

        if (!unit) return;
        const piece = pieceForUnit(unit);
        const image = document.createElement("img");
        image.className = "test-space-piece-image";
        image.src = piece?.images?.[unit.team] || "";
        image.alt = `${unit.team} ${piece?.name || "piece"}`;
        image.draggable = false;
        square.appendChild(image);
        pieceImages.set(square, image);
    }

    function renderBoard() {
        const selected = state.unitById.get(state.selectedUnitId) || null;
        const ranges = getSelectedRanges();

        // The 400 tile nodes are cached once. Occupancy lookup is O(1) and the
        // image element is only changed when that tile's occupant changes.
        for (const square of boardSquares) {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            const index = positionKey(row, col);
            const unit = state.unitIndex.get(index) || null;
            const marker = state.markers.get(index);
            const manualMove = marker === "move" || marker === "both";
            const manualAttack = marker === "attack" || marker === "both";
            const showMove = ranges.moves.has(index) || manualMove;
            const showAttack = ranges.attacks.has(index) || manualAttack || (ranges.previews.has(index) && showMove);
            const showAttackPreview = ranges.previews.has(index) && !manualAttack && !showMove;

            square.classList.toggle("is-move", showMove);
            square.classList.toggle("is-attack", showAttack);
            square.classList.toggle("is-attack-preview", showAttackPreview);
            square.classList.toggle("has-manual-marker", Boolean(marker));
            square.classList.toggle("is-selected-unit", Boolean(selected && selected.id === unit?.id));
            square.classList.toggle("is-occupied", Boolean(unit));
            syncSquarePieceImage(square, unit);

            if (unit) {
                const piece = pieceForUnit(unit);
                square.setAttribute("aria-label", `${coordinate(row, col)}, ${unit.team} ${piece?.name || "piece"}`);
            } else {
                square.setAttribute("aria-label", `${coordinate(row, col)}, empty`);
            }
        }

        updateCount();
        if (selected) {
            const piece = pieceForUnit(selected);
            selectedName.textContent = `${selected.team} · ${piece?.name || "Unknown"}`;
            selectedHint.textContent = `${coordinate(selected.row, selected.col)} · Purple: move · Red: attack`;
        } else if (state.mode === "place" && state.selectedPiece) {
            selectedName.textContent = state.selectedPiece.name;
            selectedHint.textContent = "Click an empty square to place. Select a placed unit to inspect its range.";
        } else if (state.mode === "erase") {
            selectedName.textContent = "ERASE MODE";
            selectedHint.textContent = "Click a unit or marker to erase it.";
        } else if (state.mode === "mark") {
            selectedName.textContent = `${markerLabel(state.markerType)} MARKER`;
            selectedHint.textContent = "Click a square to place the marker. Click the same marker again to remove it.";
        } else if (state.mode === "barrier") {
            selectedName.textContent = state.barrierType === "opening" ? "OPENING SEAL EDITOR" : "MAP BARRIER EDITOR";
            selectedHint.textContent = "Click the bright intersections to create a connected path.";
        }
    }

    function handleSquareClick(event) {
        const square = event.target.closest(".test-space-square");
        if (!square) return;
        const row = Number(square.dataset.row);
        const col = Number(square.dataset.col);
        const existing = unitAt(row, col);
        const key = positionKey(row, col);

        if (state.nullZoneCenterMode) {
            state.nullZoneCenter = { row, col };
            state.nullZoneCenterMode = false;
            nullZoneButton?.setAttribute("aria-pressed", "true");
            startNullZonePreview(state.nullZoneCenter);
            return;
        }

        if (state.mode === "barrier") {
            setStatus("BARRIER EDITOR · Select the small intersections on the board, not the squares.");
            return;
        }

        if (state.mode === "erase") {
            const removedMarker = state.markers.delete(key);
            let removedUnit = false;
            if (existing) {
                const piece = pieceForUnit(existing);
                state.units = state.units.filter(unit => unit.id !== existing.id);
                if (state.selectedUnitId === existing.id) state.selectedUnitId = null;
                rebuildUnitIndex();
                setStatus(`${existing.team} ${piece?.name || "Unit"} removed from ${coordinate(row, col)}${removedMarker ? " with its marker" : ""}.`);
                removedUnit = true;
            }
            if (!removedUnit && removedMarker) setStatus(`Marker removed from ${coordinate(row, col)}.`);
            if (!removedUnit && !removedMarker) return;
            renderBoard();
            return;
        }

        if (state.mode === "mark") {
            const currentMarker = state.markers.get(key);
            if (currentMarker === state.markerType) {
                state.markers.delete(key);
                setStatus(`${markerLabel(state.markerType)} marker removed from ${coordinate(row, col)}.`);
            } else {
                state.markers.set(key, state.markerType);
                setStatus(`${markerLabel(state.markerType)} marker placed at ${coordinate(row, col)}.`);
            }
            renderBoard();
            return;
        }

        if (existing) {
            state.selectedUnitId = existing.id;
            const piece = pieceForUnit(existing);
            state.cachedRanges = null;
            setStatus(`${existing.team} ${piece?.name || "Unit"} selected at ${coordinate(row, col)}. Ranges are highlighted.`);
            renderBoard();
            return;
        }

        if (!state.selectedPiece) {
            setStatus("Choose a piece from the list before placing it.");
            return;
        }

        const piece = state.selectedPiece;
        const unit = {
            id: state.nextId++,
            pieceId: piece.id,
            team: state.team,
            row,
            col,
            killustActive: false,
            hardcoreArmed: false
        };
        state.units.push(unit);
        rebuildUnitIndex();
        state.selectedUnitId = unit.id;
        setStatus(`${unit.team} ${piece.name} placed at ${coordinate(row, col)}. Its movement and attack ranges are shown.`);
        renderBoard();
    }

    function createBoard() {
        const fragment = document.createDocumentFragment();
        for (let row = 0; row < BOARD_SIZE; row += 1) {
            for (let col = 0; col < BOARD_SIZE; col += 1) {
                const square = document.createElement("button");
                square.type = "button";
                square.className = `test-space-square ${(row + col) % 2 === 0 ? "light-square" : "dark-square"}`;
                square.dataset.row = String(row);
                square.dataset.col = String(col);
                square.dataset.testUnitId = "";
                square.title = coordinate(row, col);
                square.setAttribute("aria-label", `${coordinate(row, col)}, empty`);
                boardSquares.push(square);
                fragment.appendChild(square);
            }
        }
        board.replaceChildren(fragment);
        // The tile effects are attached once at construction, not on every render.
        window.NULLFIELD_FIELD_EFFECTS?.decorateBoard?.(board);
        board.addEventListener("click", handleSquareClick);
        renderEnvironmentBarriers();
    }

    /* ---------------------- Custom barrier editor ---------------------- */

    function ensureVertexLayer() {
        if (state.vertexLayer?.isConnected) return state.vertexLayer;
        const layer = document.createElement("div");
        layer.className = "test-space-vertex-layer";
        layer.setAttribute("aria-label", "Barrier path intersections");
        const fragment = document.createDocumentFragment();
        for (let y = 0; y <= BOARD_SIZE; y += 1) {
            for (let x = 0; x <= BOARD_SIZE; x += 1) {
                const point = document.createElement("button");
                point.type = "button";
                point.className = "test-space-vertex";
                point.dataset.x = String(x);
                point.dataset.y = String(y);
                point.style.left = `${(x / BOARD_SIZE) * 100}%`;
                point.style.top = `${(y / BOARD_SIZE) * 100}%`;
                point.setAttribute("aria-label", `Intersection ${x}, ${y}`);
                fragment.appendChild(point);
            }
        }
        layer.appendChild(fragment);
        layer.addEventListener("click", handleVertexClick);
        board.appendChild(layer);
        state.vertexLayer = layer;
        state.draftSvg = null;
        renderDraftPath();
        return layer;
    }

    function removeVertexLayer() {
        if (state.vertexLayer?.isConnected) state.vertexLayer.remove();
        state.vertexLayer = null;
        state.draftSvg = null;
    }

    function updateDraftPointMarkers() {
        if (!state.vertexLayer) return;
        const allPoints = state.vertexLayer.querySelectorAll(".test-space-vertex");
        allPoints.forEach(button => {
            const x = Number(button.dataset.x);
            const y = Number(button.dataset.y);
            const index = state.draftPoints.findIndex(point => point.x === x && point.y === y);
            button.classList.toggle("is-draft-point", index >= 0);
            button.classList.toggle("is-draft-start", index === 0);
            button.classList.toggle("is-draft-current", index === state.draftPoints.length - 1 && index >= 0);
        });
    }

    function renderDraftPath() {
        const layer = state.vertexLayer;
        if (!layer) return;
        if (!state.draftSvg) {
            const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            svg.setAttribute("viewBox", "0 0 20 20");
            svg.setAttribute("preserveAspectRatio", "none");
            svg.classList.add("test-space-barrier-draft-svg");
            const glow = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
            glow.classList.add("test-space-barrier-draft-glow");
            glow.setAttribute("points", "");
            const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
            line.classList.add("test-space-barrier-draft-line");
            line.setAttribute("points", "");
            svg.append(glow, line);
            layer.prepend(svg);
            state.draftSvg = svg;
        }
        const points = state.draftPoints.map(point => `${point.x},${point.y}`).join(" ");
        state.draftSvg.querySelectorAll("polyline").forEach(line => line.setAttribute("points", points));
        updateDraftPointMarkers();
        updateBarrierControls();
    }

    function isAllowedVertex(point) {
        if (state.barrierType === "map") {
            return point.x >= 1 && point.x <= 19 && point.y >= 1 && point.y <= 19;
        }
        return point.x >= 0 && point.x <= 20 && point.y >= 1 && point.y <= 19 ||
            point.y >= 0 && point.y <= 20 && point.x >= 1 && point.x <= 19;
    }

    function segmentFromPoints(a, b) {
        if (a.y === b.y) {
            const delta = b.x - a.x;
            return { orientation: "horizontal", boundary: a.y - 1, start: Math.min(a.x, b.x), length: Math.abs(delta), direction: Math.sign(delta) };
        }
        if (a.x === b.x) {
            const delta = b.y - a.y;
            return { orientation: "vertical", boundary: a.x - 1, start: Math.min(a.y, b.y), length: Math.abs(delta), direction: Math.sign(delta) };
        }
        return null;
    }

    function makeSegmentsFromPoints(points) {
        const segments = [];
        for (let index = 1; index < points.length; index += 1) {
            const segment = segmentFromPoints(points[index - 1], points[index]);
            if (!segment || segment.length < 1) return null;
            const previous = segments[segments.length - 1];
            if (previous && previous.orientation === segment.orientation) {
                if (previous.direction !== segment.direction || previous.boundary !== segment.boundary) return null;
                previous.start = Math.min(previous.start, segment.start);
                previous.length += segment.length;
            } else {
                segments.push(segment);
            }
        }
        return segments;
    }

    function pointKey(point) { return `${point.x},${point.y}`; }

    function pathHasRepeatedVertices(points) {
        const keys = new Set();
        for (const point of points) {
            const key = pointKey(point);
            if (keys.has(key)) return true;
            keys.add(key);
        }
        return false;
    }

    function edgeKeysForSegments(segments) {
        const edges = new Set();
        for (const segment of segments) {
            for (let offset = 0; offset < segment.length; offset += 1) {
                edges.add(`${segment.orientation}:${segment.boundary}:${segment.start + offset}`);
            }
        }
        return edges;
    }

    function pathVertexKeys(points) {
        return new Set(points.map(pointKey));
    }

    function handleVertexClick(event) {
        const button = event.target.closest(".test-space-vertex");
        if (!button || state.mode !== "barrier") return;
        const point = { x: Number(button.dataset.x), y: Number(button.dataset.y) };
        if (!isAllowedVertex(point)) {
            setStatus("This intersection is outside the allowed barrier area. Choose an interior point.");
            return;
        }
        const previous = state.draftPoints[state.draftPoints.length - 1];
        if (previous) {
            if (previous.x === point.x && previous.y === point.y) return;
            if (previous.x !== point.x && previous.y !== point.y) {
                setStatus("A barrier path must travel horizontally or vertically. Choose an intersection on the same row or column.");
                return;
            }
            const nextPoints = [...state.draftPoints, point];
            if (pathHasRepeatedVertices(nextPoints)) {
                setStatus("A barrier path cannot cross or revisit one of its previous intersections.");
                return;
            }
            const nextSegments = makeSegmentsFromPoints(nextPoints);
            if (!nextSegments || nextSegments.length - 1 > MAX_TURNS) {
                setStatus(`A barrier can have up to ${MAX_TURNS} right-angle turns.`);
                return;
            }
            const totalLength = nextSegments.reduce((sum, segment) => sum + segment.length, 0);
            const limit = state.barrierType === "map" ? MAX_MAP_LENGTH : 40;
            if (totalLength > limit) {
                setStatus(state.barrierType === "map"
                    ? `Map barriers can be at most ${MAX_MAP_LENGTH} tiles long.`
                    : "The opening seal path is too long. Shorten the path and try again.");
                return;
            }
            const oldSegments = makeSegmentsFromPoints(state.draftPoints) || [];
            const newSegment = segmentFromPoints(previous, point);
            const newEdges = edgeKeysForSegments([newSegment]);
            const oldEdges = edgeKeysForSegments(oldSegments);
            for (const edge of newEdges) {
                if (oldEdges.has(edge)) {
                    setStatus("A barrier path cannot overlap one of its existing segments.");
                    return;
                }
            }
            // Prevent a new run from crossing an earlier run anywhere except
            // the one shared endpoint where the new segment begins.
            for (const oldSegment of oldSegments) {
                if (oldSegment.orientation === newSegment.orientation) continue;
                const horizontal = oldSegment.orientation === "horizontal" ? oldSegment : newSegment;
                const vertical = oldSegment.orientation === "vertical" ? oldSegment : newSegment;
                const crossX = vertical.boundary + 1;
                const crossY = horizontal.boundary + 1;
                const withinHorizontal = crossX >= horizontal.start && crossX <= horizontal.start + horizontal.length;
                const withinVertical = crossY >= vertical.start && crossY <= vertical.start + vertical.length;
                if (withinHorizontal && withinVertical && !(crossX === previous.x && crossY === previous.y)) {
                    setStatus("A barrier path cannot cross itself. Choose another direction.");
                    return;
                }
            }
            const priorVertices = pathVertexKeys(state.draftPoints.slice(0, -1));
            const dx = Math.sign(point.x - previous.x);
            const dy = Math.sign(point.y - previous.y);
            let x = previous.x + dx;
            let y = previous.y + dy;
            while (x !== point.x || y !== point.y) {
                if (priorVertices.has(`${x},${y}`)) {
                    setStatus("A barrier path cannot cross itself. Choose another direction.");
                    return;
                }
                x += dx;
                y += dy;
            }
        }
        state.draftPoints.push(point);
        renderDraftPath();
        const pointsCount = state.draftPoints.length;
        setStatus(`${state.barrierType === "opening" ? "OPENING SEAL" : "MAP BARRIER"} · ${pointsCount} intersection${pointsCount === 1 ? "" : "s"} selected. Continue the path, then SUMMON.`);
        setBarrierHint(state.barrierType === "map"
            ? `Map barrier: up to ${MAX_MAP_LENGTH} tiles, ${MAX_TURNS} turns, ${MAX_MAP_BARRIERS} total.`
            : `Opening seal: up to ${MAX_TURNS} turns. SUMMON replaces the current seal.`);
    }

    function beginBarrierDraw() {
        if (state.barrierType === "map" && state.mapBarriers.length >= MAX_MAP_BARRIERS) {
            setStatus(`All ${MAX_MAP_BARRIERS} TEST SPACE map barrier slots are occupied. Clear one before adding another.`);
            return;
        }
        state.draftPoints = [];
        setMode("barrier");
        renderDraftPath();
        setStatus(`DRAW ${state.barrierType === "opening" ? "OPENING SEAL" : "MAP BARRIER"} · Click the first bright intersection.`);
        setBarrierHint("Select two or more intersections in sequence. Each new point must continue in a straight line or turn 90 degrees.");
    }

    function undoBarrierPoint() {
        if (state.mode !== "barrier" || !state.draftPoints.length) return;
        state.draftPoints.pop();
        renderDraftPath();
        setStatus(`BARRIER EDITOR · ${state.draftPoints.length} intersection${state.draftPoints.length === 1 ? "" : "s"} remaining.`);
    }

    function finalizeBarrier() {
        if (state.mode !== "barrier" || state.draftPoints.length < 2) return;
        const segments = makeSegmentsFromPoints(state.draftPoints);
        if (!segments?.length) {
            setStatus("This barrier path is invalid. Draw a connected horizontal/vertical path.");
            return;
        }
        if (state.barrierType === "opening") {
            state.openingBarrier = { id: "test-opening-barrier", segments };
            setStatus(`OPENING SEAL SUMMONED · ${segments.length - 1} right-angle turn${segments.length === 2 ? "" : "s"}.`);
        } else {
            if (state.mapBarriers.length >= MAX_MAP_BARRIERS) {
                setStatus(`Only ${MAX_MAP_BARRIERS} map barriers can be placed in TEST SPACE.`);
                return;
            }
            state.mapBarriers.push({
                id: `test-map-barrier-${state.nextBarrierId++}`,
                segments,
                turnsUntilMove: null
            });
            setStatus(`MAP BARRIER SUMMONED · ${state.mapBarriers.length}/${MAX_MAP_BARRIERS} walls placed.`);
        }
        state.draftPoints = [];
        setMode("place");
        renderEnvironmentBarriers();
        setBarrierHint("Barrier placed. Select DRAW to create another custom path.");
    }

    function renderOpeningBarrier() {
        board.querySelector(":scope > .test-space-opening-layer")?.remove();
        if (!state.openingBarrier?.segments?.length) return;
        const layer = document.createElement("div");
        layer.className = "test-space-opening-layer";
        layer.setAttribute("aria-label", "Custom opening seal");
        layer.setAttribute("aria-hidden", "true");

        state.openingBarrier.segments.forEach((segment, segmentIndex) => {
            const element = document.createElement("div");
            element.className = `opening-barrier test-space-opening-segment${segment.orientation === "vertical" ? " is-vertical" : " is-horizontal"}`;
            if (segment.orientation === "horizontal") {
                element.style.left = `${segment.start / BOARD_SIZE * 100}%`;
                element.style.top = `${(segment.boundary + 1) / BOARD_SIZE * 100}%`;
                element.style.width = `${segment.length / BOARD_SIZE * 100}%`;
                element.style.transform = "translateY(-50%)";
            } else {
                element.style.left = `${(segment.boundary + 1) / BOARD_SIZE * 100}%`;
                element.style.top = `${segment.start / BOARD_SIZE * 100}%`;
                element.style.width = "var(--opening-barrier-height, clamp(7px, 1.35%, 12px))";
                element.style.height = `${segment.length / BOARD_SIZE * 100}%`;
                element.style.transform = "translateX(-50%)";
            }
            element.setAttribute("aria-hidden", "true");

            const rail = document.createElement("span");
            rail.className = "opening-barrier-rail";
            element.appendChild(rail);
            for (let index = 0; index < 9; index += 1) {
                const node = document.createElement("span");
                node.className = `opening-barrier-node${index === 4 ? " opening-barrier-node-core" : ""}`;
                if (segment.orientation === "vertical") {
                    node.style.left = "50%";
                    node.style.top = `${(index / 8) * 100}%`;
                } else {
                    node.style.left = `${(index / 8) * 100}%`;
                }
                element.appendChild(node);
            }
            if (segmentIndex === 0 && segment.orientation === "horizontal") {
                const label = document.createElement("span");
                label.className = "opening-barrier-label";
                label.textContent = "OPENING SEAL";
                element.appendChild(label);
            }
            layer.appendChild(element);
        });

        if (state.openingBarrier.segments.length > 1) {
            state.openingBarrier.segments.slice(0, -1).forEach(segment => {
                const x = segment.orientation === "horizontal"
                    ? segment.start + segment.length * (segment.direction >= 0 ? 1 : 0)
                    : segment.boundary + 1;
                const y = segment.orientation === "horizontal"
                    ? segment.boundary + 1
                    : segment.start + segment.length * (segment.direction >= 0 ? 1 : 0);
                const corner = document.createElement("span");
                corner.className = "test-space-opening-corner";
                corner.style.left = `${x / BOARD_SIZE * 100}%`;
                corner.style.top = `${y / BOARD_SIZE * 100}%`;
                layer.appendChild(corner);
            });
        }
        board.appendChild(layer);
    }

    function renderEnvironmentBarriers() {
        renderOpeningBarrier();
        window.NULLFIELD_MAP_BARRIER?.renderCustomForBoard?.(board, state.mapBarriers, "test-space-map-barrier-layer");
        updateCount();
        updateBarrierControls();
    }

    function chooseBarrierType(type) {
        if (!["opening", "map"].includes(type)) return;
        state.barrierType = type;
        state.draftPoints = [];
        updateBarrierControls();
        if (state.mode === "barrier") {
            renderDraftPath();
            setStatus(`DRAW ${type === "opening" ? "OPENING SEAL" : "MAP BARRIER"} · Select the first intersection.`);
        }
        setBarrierHint(type === "map"
            ? `Map walls use the game's red/violet glitch design. Up to ${MAX_MAP_LENGTH} tiles and ${MAX_TURNS} turns each.`
            : "The opening seal uses the game's violet energy design. SUMMON replaces the current seal.");
    }

    /* ---------------------- Field anomaly previews ---------------------- */

    function createFogAtmosphere() {
        const atmosphere = document.createElement("div");
        atmosphere.className = "nf-fog-atmosphere is-active test-space-fog-atmosphere";
        atmosphere.setAttribute("aria-hidden", "true");
        atmosphere.innerHTML = [
            '<span class="nf-fog-depth nf-fog-depth-back"></span>',
            '<span class="nf-fog-depth nf-fog-depth-front"></span>',
            '<span class="nf-fog-depth nf-fog-depth-low"></span>',
            '<span class="nf-fog-grain"></span>'
        ].join("");
        atmosphere.style.setProperty("--nf-fog-back-duration", "36s");
        atmosphere.style.setProperty("--nf-fog-front-duration", "27s");
        atmosphere.style.setProperty("--nf-fog-low-duration", "22s");
        atmosphere.style.setProperty("--nf-fog-grain-duration", "46s");
        document.body.appendChild(atmosphere);
        return atmosphere;
    }

    function createFogBoardHaze() {
        const haze = document.createElement("div");
        haze.className = "nf-fog-board-haze is-active test-space-fog-board-haze";
        haze.setAttribute("aria-hidden", "true");
        haze.innerHTML = [
            '<span class="nf-fog-board-cloud nf-fog-board-cloud--far"></span>',
            '<span class="nf-fog-board-cloud nf-fog-board-cloud--middle"></span>',
            '<span class="nf-fog-board-cloud nf-fog-board-cloud--near"></span>',
            '<span class="nf-fog-board-cloud nf-fog-board-cloud--wisps"></span>'
        ].join("");
        haze.style.setProperty("--nf-fog-far-duration", "49s");
        haze.style.setProperty("--nf-fog-middle-duration", "35s");
        haze.style.setProperty("--nf-fog-near-duration", "28s");
        haze.style.setProperty("--nf-fog-wisps-duration", "22s");
        board.appendChild(haze);
        return haze;
    }

    function showAnomalyTitle(type) {
        const title = document.createElement("img");
        const isFog = type === "fog";
        const isNullZone = type === "null-zone";
        title.className = isFog ? "nf-fog-title" : isNullZone ? "nf-null-zone-title" : "nf-blackout-title";
        title.src = isFog ? "sub-images/Fog.png" : isNullZone ? "sub-images/NULL-ZONE.png" : "sub-images/Blackout.png";
        title.alt = "";
        title.loading = "eager";
        title.decoding = "async";
        title.draggable = false;
        title.setAttribute("aria-hidden", "true");
        document.body.appendChild(title);
        state.anomalyTitle = title;
        window.requestAnimationFrame(() => {
            if (state.anomaly !== type || !title.isConnected) return;
            title.classList.add("is-visible");
        });
        state.anomalyTitleTimer = window.setTimeout(() => {
            title.classList.remove("is-visible");
            state.anomalyTitleTimer = null;
        }, isNullZone ? 5000 : 5400);
    }

    function stopAnomalyPreview() {
        state.nullZoneCenterMode = false;
        if (state.anomalyTitleTimer !== null) {
            window.clearTimeout(state.anomalyTitleTimer);
            state.anomalyTitleTimer = null;
        }
        state.anomalyTitle?.remove();
        state.anomalyTitle = null;
        state.fogAtmosphere?.remove();
        state.fogAtmosphere = null;
        state.fogBoardHaze?.remove();
        state.fogBoardHaze = null;
        state.blackoutOverlay?.remove();
        state.blackoutOverlay = null;
        state.blackoutVignette?.remove();
        state.blackoutVignette = null;
        board.querySelectorAll(":scope > .test-space-square > .nf-blackout-shade").forEach(shade => shade.remove());
        board.querySelectorAll(":scope > .test-space-square.nf-null-zone-tile").forEach(square => {
            square.classList.remove("nf-null-zone-tile", "nf-null-zone-core");
            square.style.removeProperty("--nf-nz-depth");
            square.style.removeProperty("--nf-nz-phase");
            square.querySelector(":scope > .nf-null-zone-cell-shade")?.remove();
        });
        state.nullZoneFrame?.remove();
        state.nullZoneFrame = null;
        state.nullZoneScreenGlitch?.remove();
        state.nullZoneScreenGlitch = null;
        view.classList.remove("test-space-fog-active", "test-space-blackout-active", "test-space-null-zone-active");
        state.anomaly = null;
        updateBarrierControls();
    }

    function startFogPreview() {
        if (state.anomaly === "fog") {
            stopAnomalyPreview();
            setStatus("FIELD ANOMALY · FOG preview ended.");
            return;
        }
        stopAnomalyPreview();
        state.anomaly = "fog";
        state.fogAtmosphere = createFogAtmosphere();
        state.fogBoardHaze = createFogBoardHaze();
        view.classList.add("test-space-fog-active");
        showAnomalyTitle("fog");
        updateBarrierControls();
        setStatus("FIELD ANOMALY · FOG preview active. Dense, slowly drifting mist is visible across the interface and field.");
    }

    function startBlackoutPreview() {
        if (state.anomaly === "blackout") {
            stopAnomalyPreview();
            setStatus("FIELD ANOMALY · BLACKOUT preview ended.");
            return;
        }
        stopAnomalyPreview();
        state.anomaly = "blackout";
        view.classList.add("test-space-blackout-active");
        const overlay = document.createElement("div");
        overlay.className = "nf-blackout-overlay is-active test-space-blackout-overlay";
        overlay.setAttribute("aria-hidden", "true");
        board.appendChild(overlay);
        state.blackoutOverlay = overlay;

        boardSquares.forEach(square => {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            const center = 9.5;
            const normalizedRadius = Math.min(1, Math.hypot(row - center, col - center) / Math.hypot(center, center));
            const shade = document.createElement("span");
            shade.className = "nf-blackout-shade";
            shade.setAttribute("aria-hidden", "true");
            shade.style.setProperty("--nf-blackout-shade-alpha", (0.25 + Math.pow(normalizedRadius, 1.62) * 0.62).toFixed(3));
            square.appendChild(shade);
        });

        const vignette = document.createElement("div");
        vignette.className = "nf-blackout-ui-vignette is-active has-title test-space-blackout-vignette";
        vignette.setAttribute("aria-hidden", "true");
        document.body.appendChild(vignette);
        state.blackoutVignette = vignette;
        window.setTimeout(() => {
            if (state.anomaly === "blackout") vignette.classList.remove("has-title");
        }, 5200);
        showAnomalyTitle("blackout");
        updateBarrierControls();
        setStatus("FIELD ANOMALY · BLACKOUT preview active. The field, barriers and interface are dimmed; no match rules are changed.");
    }


    function startNullZonePreview(chosenCenter = null) {
        if (state.anomaly === "null-zone") {
            stopAnomalyPreview();
            setStatus("FIELD ANOMALY · NULL ZONE preview ended.");
            return;
        }
        stopAnomalyPreview();
        state.anomaly = "null-zone";
        const centerRow = chosenCenter?.row ?? (Math.floor(Math.random() * 12) + 4);
        const centerCol = chosenCenter?.col ?? (Math.floor(Math.random() * 12) + 4);

        for (const square of boardSquares) {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            const distance = Math.abs(row - centerRow) + Math.abs(col - centerCol);
            if (distance > 4) continue;
            square.classList.add("nf-null-zone-tile");
            square.style.setProperty("--nf-nz-depth", (1 - distance * .052).toFixed(3));
            square.style.setProperty("--nf-nz-phase", `${Math.floor(Math.random() * 1801) - 900}ms`);
            if (distance === 0) square.classList.add("nf-null-zone-core");
            const texture = document.createElement("span");
            texture.className = "nf-null-zone-cell-shade";
            texture.setAttribute("aria-hidden", "true");
            texture.innerHTML = [
                '<span class="nf-null-zone-cell-scan"></span>',
                '<span class="nf-null-zone-cell-tear"></span>',
                '<span class="nf-null-zone-cell-noise"></span>'
            ].join("");
            square.appendChild(texture);
        }

        const frame = document.createElement("div");
        frame.className = "nf-null-zone-board-frame is-active";
        frame.setAttribute("aria-hidden", "true");
        frame.innerHTML = [
            '<span class="nf-null-zone-frame-corner nf-null-zone-frame-corner--tl"></span>',
            '<span class="nf-null-zone-frame-corner nf-null-zone-frame-corner--tr"></span>',
            '<span class="nf-null-zone-frame-corner nf-null-zone-frame-corner--bl"></span>',
            '<span class="nf-null-zone-frame-corner nf-null-zone-frame-corner--br"></span>',
            '<span class="nf-null-zone-frame-tear"></span>'
        ].join("");
        board.appendChild(frame);
        state.nullZoneFrame = frame;

        const screenGlitch = document.createElement("div");
        screenGlitch.className = "nf-null-zone-screen-glitch is-active";
        screenGlitch.setAttribute("aria-hidden", "true");
        screenGlitch.innerHTML = [
            '<span class="nf-null-zone-screen-edge nf-null-zone-screen-edge--top"></span>',
            '<span class="nf-null-zone-screen-edge nf-null-zone-screen-edge--right"></span>',
            '<span class="nf-null-zone-screen-edge nf-null-zone-screen-edge--bottom"></span>',
            '<span class="nf-null-zone-screen-edge nf-null-zone-screen-edge--left"></span>',
            '<span class="nf-null-zone-screen-tear"></span>',
            '<span class="nf-null-zone-screen-grain"></span>'
        ].join("");
        document.body.appendChild(screenGlitch);
        state.nullZoneScreenGlitch = screenGlitch;

        view.classList.add("test-space-null-zone-active");
        showAnomalyTitle("null-zone");
        updateBarrierControls();
        setStatus(`FIELD ANOMALY · NULL ZONE preview active · CENTER ${coordinate(centerRow, centerCol)}. Click NULL ZONE again to choose another centre.`);
    }

    /* ---------------------- Navigation and event wiring ---------------------- */

    function openTestSpace() {
        document.getElementById("menu-landing").hidden = true;
        document.getElementById("piece-archive-view").hidden = true;
        document.getElementById("saved-games-view").hidden = true;
        view.hidden = false;
        view.classList.remove("test-space-entering");
        void view.offsetWidth;
        view.classList.add("test-space-entering");
        window.dispatchEvent(new Event("resize"));
    }

    function closeTestSpace() {
        stopAnomalyPreview();
        state.draftPoints = [];
        setMode("place");
        view.hidden = true;
        view.classList.remove("test-space-entering");
        document.getElementById("menu-landing").hidden = false;
        const landing = document.getElementById("menu-landing");
        landing.classList.remove("menu-landing-refresh");
        void landing.offsetWidth;
        landing.classList.add("menu-landing-refresh");
    }

    openButton.addEventListener("click", openTestSpace);
    backButton.addEventListener("click", closeTestSpace);
    placeButton?.addEventListener("click", () => setMode("place"));
    eraseButton?.addEventListener("click", () => setMode("erase"));
    clearButton?.addEventListener("click", () => {
        state.units = [];
        state.unitIndex.clear();
        state.unitById.clear();
        state.unitRevision += 1;
        state.cachedRanges = null;
        state.markers.clear();
        state.selectedUnitId = null;
        setMode("place");
        setStatus("The test board has been cleared.");
    });
    teamButtons.forEach(button => button.addEventListener("click", () => selectTeam(button.dataset.testTeam)));
    markerButtons.forEach(button => button.addEventListener("click", () => selectMarker(button.dataset.testMarker)));
    barrierTypeButtons.forEach(button => button.addEventListener("click", () => chooseBarrierType(button.dataset.testBarrierType)));
    barrierDrawButton?.addEventListener("click", beginBarrierDraw);
    barrierUndoButton?.addEventListener("click", undoBarrierPoint);
    barrierSummonButton?.addEventListener("click", finalizeBarrier);
    openingClearButton?.addEventListener("click", () => {
        state.openingBarrier = null;
        renderEnvironmentBarriers();
        setStatus("OPENING SEAL removed from TEST SPACE.");
    });
    mapClearButton?.addEventListener("click", () => {
        state.mapBarriers = [];
        renderEnvironmentBarriers();
        setStatus("All custom map barriers have been removed from TEST SPACE.");
    });
    fogButton?.addEventListener("click", startFogPreview);
    blackoutButton?.addEventListener("click", startBlackoutPreview);
    nullZoneButton?.addEventListener("click", () => {
        if (state.anomaly === "null-zone") {
            stopAnomalyPreview();
            state.nullZoneCenterMode = false;
            setStatus("NULL ZONE preview ended.");
            return;
        }
        stopAnomalyPreview();
        state.nullZoneCenterMode = true;
        state.mode = "place";
        setStatus("NULL ZONE · Click any board square to set its centre. The diamond is clipped naturally at board edges.");
        selectedHint.textContent = "Click a board square to choose the NULL ZONE centre.";
    });

    createBoard();
    renderPieceList();
    selectedName.textContent = state.selectedPiece?.name || "None";
    setMode("place");
    updateBarrierControls();
    setBarrierHint("Opening seal is active across the centre. Draw a custom path by selecting board intersections.");
})();
