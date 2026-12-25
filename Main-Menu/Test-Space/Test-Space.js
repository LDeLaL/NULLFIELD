/* =========================================
   NULLFIELD - TEST SPACE
   Free placement board for inspecting real piece movement and attack ranges.
   ========================================= */
(() => {
    "use strict";

    const BOARD_SIZE = 20;
    const registry = window.NULLFIELD_PIECES || {};
    const pieces = Object.values(registry);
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
    const teamButtons = [...document.querySelectorAll("[data-test-team]")];
    const markerButtons = [...document.querySelectorAll("[data-test-marker]")];

    if (!view || !openButton || !backButton || !board || !list || !pieces.length) return;

    const state = {
        units: [],
        markers: new Map(),
        selectedPiece: pieces[0],
        selectedUnitId: null,
        team: "WHITE",
        mode: "place",
        markerType: "move",
        nextId: 1
    };

    const inBounds = (row, col) =>
        Number.isInteger(row) && Number.isInteger(col) &&
        row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
    const coordinate = (row, col) => `${String.fromCharCode(65 + col)}${BOARD_SIZE - row}`;
    const pieceById = id => pieces.find(piece => piece.id === id) || null;
    const unitAt = (row, col) => state.units.find(unit => unit.row === row && unit.col === col) || null;

    function setStatus(message) {
        if (status) status.textContent = message;
    }

    function markerLabel(type) {
        return type === "attack" ? "ATTACK" : type === "both" ? "BOTH" : "MOVE";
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

        if (mode === "erase") {
            selectedHint.textContent = "Click a unit or marker to erase it.";
            setStatus("ERASE MODE · Click a square to remove its unit and/or marker.");
        } else if (mode === "mark") {
            selectedHint.textContent = `${markerLabel(state.markerType)} marker · Click a square to place it; click the same marker again to remove it.`;
            setStatus(`MARK MODE · ${markerLabel(state.markerType)} marker selected. Click a square to place it.`);
        } else {
            selectedHint.textContent = state.selectedPiece
                ? "Click an empty square to place. Select a placed unit to inspect its range."
                : "Select a unit from the list to place it.";
            setStatus(state.selectedPiece
                ? `PLACE MODE · ${state.selectedPiece.name} (${state.team}) is ready to place.`
                : "Select a unit from the list to place it.");
        }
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
        list.replaceChildren();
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
            list.appendChild(button);
        });
    }

    function normalizeTargets(result) {
        const targets = new Set();
        if (!Array.isArray(result)) return targets;
        result.forEach(position => {
            if (inBounds(position?.row, position?.col)) {
                targets.add(`${position.row},${position.col}`);
            }
        });
        return targets;
    }

    function getSelectedRanges() {
        const unit = state.units.find(item => item.id === state.selectedUnitId);
        const piece = unit ? pieceById(unit.pieceId) : null;
        if (!unit || !piece) {
            return { moves: new Set(), attacks: new Set(), previews: new Set() };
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

        // Empty reachable squares are movement markers. A square occupied by an
        // enemy is marked as an attack only when the piece's real attack rule allows it.
        moveTargets.forEach(key => {
            const [row, col] = key.split(",").map(Number);
            const occupant = unitAt(row, col);
            if (!occupant) {
                moves.add(key);
            } else if (occupant.team !== unit.team && attackTargets.has(key)) {
                moves.add(key);
                attacks.add(key);
            }
        });

        // Empty attack-only squares get a faint red preview, like the main game.
        // Actual enemy targets receive a solid red marker (split with purple if movable).
        attackTargets.forEach(key => {
            const [row, col] = key.split(",").map(Number);
            const occupant = unitAt(row, col);
            if (!occupant) {
                if (!moves.has(key)) previews.add(key);
            } else if (occupant.team !== unit.team) {
                attacks.add(key);
            }
        });

        return { moves, attacks, previews };
    }

    function renderBoard() {
        const selected = state.units.find(unit => unit.id === state.selectedUnitId) || null;
        const ranges = getSelectedRanges();

        board.querySelectorAll(".test-space-square").forEach(square => {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            const unit = unitAt(row, col);
            const key = `${row},${col}`;
            const marker = state.markers.get(key);
            const manualMove = marker === "move" || marker === "both";
            const manualAttack = marker === "attack" || marker === "both";
            const showMove = ranges.moves.has(key) || manualMove;
            const showAttack = ranges.attacks.has(key) || manualAttack || (ranges.previews.has(key) && showMove);
            const showAttackPreview = ranges.previews.has(key) && !manualAttack && !showMove;
            square.classList.toggle("is-move", showMove);
            square.classList.toggle("is-attack", showAttack);
            square.classList.toggle("is-attack-preview", showAttackPreview);
            square.classList.toggle("has-manual-marker", Boolean(marker));
            square.classList.toggle("is-selected-unit", Boolean(selected && selected.id === unit?.id));
            square.classList.toggle("is-occupied", Boolean(unit));
            square.replaceChildren();
            const ambientLayer = document.createElement("span");
            ambientLayer.className = "nf-tile-ambient";
            ambientLayer.setAttribute("aria-hidden", "true");
            square.appendChild(ambientLayer);
            window.NULLFIELD_FIELD_EFFECTS?.decorateSquare?.(square);

            if (unit) {
                const piece = pieceById(unit.pieceId);
                const image = document.createElement("img");
                image.className = "test-space-piece-image";
                image.src = piece?.images?.[unit.team] || "";
                image.alt = `${unit.team} ${piece?.name || "piece"}`;
                image.draggable = false;
                square.appendChild(image);
                square.setAttribute("aria-label", `${coordinate(row, col)}, ${unit.team} ${piece?.name || "piece"}`);
            } else {
                square.setAttribute("aria-label", `${coordinate(row, col)}, empty`);
            }
        });

        count.textContent = `${state.units.length} ${state.units.length === 1 ? "UNIT" : "UNITS"} · ${state.markers.size} MARKS`;
        if (selected) {
            const piece = pieceById(selected.pieceId);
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
        }
    }

    function handleSquareClick(event) {
        const square = event.target.closest(".test-space-square");
        if (!square) return;
        const row = Number(square.dataset.row);
        const col = Number(square.dataset.col);
        const existing = unitAt(row, col);
        const key = `${row},${col}`;

        if (state.mode === "erase") {
            const removedMarker = state.markers.delete(key);
            let removedUnit = false;
            if (existing) {
                const piece = pieceById(existing.pieceId);
                state.units = state.units.filter(unit => unit.id !== existing.id);
                if (state.selectedUnitId === existing.id) state.selectedUnitId = null;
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
            const piece = pieceById(existing.pieceId);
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
                square.title = coordinate(row, col);
                square.setAttribute("aria-label", `${coordinate(row, col)}, empty`);
                fragment.appendChild(square);
            }
        }
        board.replaceChildren(fragment);
        window.NULLFIELD_FIELD_EFFECTS?.decorateBoard?.(board);
        board.addEventListener("click", handleSquareClick);
    }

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
        state.markers.clear();
        state.selectedUnitId = null;
        setMode("place");
        setStatus("The test board has been cleared.");
    });
    teamButtons.forEach(button => {
        button.addEventListener("click", () => selectTeam(button.dataset.testTeam));
    });
    markerButtons.forEach(button => {
        button.addEventListener("click", () => selectMarker(button.dataset.testMarker));
    });

    createBoard();
    renderPieceList();
    selectedName.textContent = state.selectedPiece?.name || "None";
    setMode("place");
})();
