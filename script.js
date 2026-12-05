/* =========================================
   NULLFIELD - Main Game System
   Movement, attacks, summons, panels and board navigation
   ========================================= */
(() => {
    "use strict";

    const BOARD_SIZE = 20;
    const INITIAL_COINS = 5;
    const ZOOM_MIN = 0.4;
    const ZOOM_MAX = 4;

    const gameState = {
        currentTurn: "WHITE",
        coins: { WHITE: INITIAL_COINS, BLACK: INITIAL_COINS },
        actions: { summonUsed: false, moveUsed: false },
        units: [],
        nextUnitId: 1,
        pendingSummon: null,
        selectedUnitId: null,
        zoom: 1,
        panX: 0,
        panY: 0,
        boardBaseSize: 500
    };

    const elements = {
        board: document.getElementById("chessboard"),
        boardViewport: document.getElementById("board-viewport"),
        boardHint: document.getElementById("board-hint"),
        currentTurn: document.getElementById("current-turn"),
        whiteCoins: document.getElementById("white-coins"),
        blackCoins: document.getElementById("black-coins"),
        whitePieceList: document.getElementById("white-piece-list"),
        blackPieceList: document.getElementById("black-piece-list"),
        summonStatus: document.getElementById("summon-status"),
        moveStatus: document.getElementById("move-status"),
        endTurnButton: document.getElementById("end-turn-button"),
        restartButton: document.getElementById("restart-button"),
        zoomOutButton: document.getElementById("zoom-out"),
        zoomInButton: document.getElementById("zoom-in"),
        zoomFitButton: document.getElementById("zoom-fit"),
        zoomLevel: document.getElementById("zoom-level"),
        unitTeam: document.getElementById("unit-team"),
        unitName: document.getElementById("unit-name"),
        unitHealth: document.getElementById("unit-health"),
        unitAttack: document.getElementById("unit-attack"),
        unitMovement: document.getElementById("unit-movement"),
        unitRange: document.getElementById("unit-range"),
        unitCost: document.getElementById("unit-cost"),
        unitDescription: document.getElementById("unit-description"),
        unitImage: document.getElementById("unit-image"),
        whitePanel: document.getElementById("white-panel"),
        blackPanel: document.getElementById("black-panel"),
        lowerPanel: document.getElementById("lower-panel"),
        whitePanelToggle: document.getElementById("white-panel-toggle"),
        blackPanelToggle: document.getElementById("black-panel-toggle"),
        bottomPanelToggle: document.getElementById("bottom-panel-toggle")
    };

    const pieceRegistry = window.NULLFIELD_PIECES || {};
    let dragState = null;
    let suppressNextClick = false;

    // ---------- Basic helpers ----------
    const isValidTeam = team => team === "WHITE" || team === "BLACK";
    const enemyOf = team => team === "WHITE" ? "BLACK" : "WHITE";
    const getPieceById = pieceId => Object.values(pieceRegistry).find(piece => piece.id === pieceId) || null;
    const getUnitAt = (row, col) => gameState.units.find(unit => unit.row === row && unit.col === col) || null;
    const getSelectedUnit = () => gameState.units.find(unit => unit.id === gameState.selectedUnitId) || null;
    const getCoordinate = (row, col) => `${String.fromCharCode(65 + col)}${BOARD_SIZE - row}`;
    const inBounds = (row, col) => row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;

    function setBoardHint(message) {
        if (elements.boardHint) elements.boardHint.textContent = message;
    }

    function imageElement(src, alt, className) {
        const image = document.createElement("img");
        image.className = className;
        image.src = src || "";
        image.alt = alt || "";
        image.draggable = false;
        image.addEventListener("error", () => {
            image.classList.add("image-missing");
            image.alt = `${alt} image not found`;
        }, { once: true });
        return image;
    }

    // ---------- Panels ----------
    const panels = {
        white: elements.whitePanel,
        black: elements.blackPanel,
        bottom: elements.lowerPanel
    };
    const panelToggles = {
        white: elements.whitePanelToggle,
        black: elements.blackPanelToggle,
        bottom: elements.bottomPanelToggle
    };

    function closeAllPanels() {
        for (const [name, panel] of Object.entries(panels)) {
            panel.classList.remove("is-open");
            panel.setAttribute("aria-hidden", "true");
            panelToggles[name].setAttribute("aria-expanded", "false");
        }
    }

    function openPanel(name) {
        const panel = panels[name];
        if (!panel) return;
        const shouldOpen = !panel.classList.contains("is-open");
        closeAllPanels();
        if (shouldOpen) {
            panel.classList.add("is-open");
            panel.setAttribute("aria-hidden", "false");
            panelToggles[name].setAttribute("aria-expanded", "true");
        }
    }

    Object.entries(panelToggles).forEach(([name, button]) => {
        button.addEventListener("click", () => openPanel(name));
    });
    document.querySelectorAll("[data-close-panel]").forEach(button => {
        button.addEventListener("click", closeAllPanels);
    });

    // ---------- Board creation and rendering ----------
    function createBoard() {
        elements.board.innerHTML = "";
        elements.board.dataset.size = `${BOARD_SIZE}x${BOARD_SIZE}`;
        elements.board.setAttribute("aria-label", `${BOARD_SIZE} by ${BOARD_SIZE} game board`);

        const fragment = document.createDocumentFragment();
        for (let row = 0; row < BOARD_SIZE; row += 1) {
            for (let col = 0; col < BOARD_SIZE; col += 1) {
                const coordinate = getCoordinate(row, col);
                const square = document.createElement("button");
                const isLight = (row + col) % 2 === 0;
                square.type = "button";
                square.className = `board-square ${isLight ? "light-square" : "dark-square"}`;
                square.dataset.row = String(row);
                square.dataset.col = String(col);
                square.dataset.coordinate = coordinate;
                square.setAttribute("aria-label", `${coordinate}, empty square`);
                square.title = coordinate;
                fragment.appendChild(square);
            }
        }
        elements.board.appendChild(fragment);
        renderUnits();
        updateBoardSize();
    }

    function renderUnits() {
        elements.board.querySelectorAll(".board-piece-image").forEach(image => image.remove());
        elements.board.querySelectorAll(".board-square").forEach(square => {
            square.classList.remove("occupied", "selected-unit");
            square.setAttribute("aria-label", `${square.dataset.coordinate}, empty square`);
        });

        for (const unit of gameState.units) {
            const square = elements.board.querySelector(
                `.board-square[data-row="${unit.row}"][data-col="${unit.col}"]`
            );
            if (!square) continue;
            const image = imageElement(unit.image, `${unit.team} ${unit.name}`, "board-piece-image");
            square.appendChild(image);
            square.classList.add("occupied");
            square.setAttribute("aria-label", `${unit.coordinate}, ${unit.team} ${unit.name}`);
            if (unit.id === gameState.selectedUnitId) square.classList.add("selected-unit");
        }
        updateBoardHighlights();
    }

    function getPieceTargets(unit, targetType) {
        const piece = getPieceById(unit.pieceId);
        const method = targetType === "attack" ? piece?.getAttackTargets : piece?.getMoveTargets;
        if (typeof method === "function") {
            return method.call(piece, unit.row, unit.col)
                .filter(pos => inBounds(pos.row, pos.col));
        }
        const offsets = targetType === "attack"
            ? (piece?.attackOffsets || unit.movementOffsets || [])
            : (piece?.movementOffsets || unit.movementOffsets || []);
        return offsets
            .map(([dr, dc]) => ({ row: unit.row + dr, col: unit.col + dc }))
            .filter(pos => inBounds(pos.row, pos.col));
    }

    function getLegalTargets(unit) {
        if (!unit || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            return { moves: [], attacks: [] };
        }
        const moveSet = getPieceTargets(unit, "move");
        const attackSet = getPieceTargets(unit, "attack");
        const moves = [];
        const attacks = [];

        for (const pos of moveSet) {
            const occupant = getUnitAt(pos.row, pos.col);
            if (!occupant) moves.push(pos);
            else if (occupant.team === enemyOf(unit.team) &&
                attackSet.some(target => target.row === pos.row && target.col === pos.col)) {
                attacks.push(pos);
            }
        }
        // Allow attack-only offsets too, when a future piece has a longer attack reach.
        for (const pos of attackSet) {
            const occupant = getUnitAt(pos.row, pos.col);
            if (occupant && occupant.team === enemyOf(unit.team) &&
                !attacks.some(target => target.row === pos.row && target.col === pos.col)) {
                attacks.push(pos);
            }
        }
        return { moves, attacks };
    }

    function updateBoardHighlights() {
        const selected = getSelectedUnit();
        const targets = getLegalTargets(selected);
        const moveKeys = new Set(targets.moves.map(pos => `${pos.row},${pos.col}`));
        const attackKeys = new Set(targets.attacks.map(pos => `${pos.row},${pos.col}`));
        const isSummoning = Boolean(gameState.pendingSummon);

        elements.board.querySelectorAll(".board-square").forEach(square => {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            const key = `${row},${col}`;
            const occupied = Boolean(getUnitAt(row, col));
            square.classList.toggle("summon-target", isSummoning && !occupied);
            square.classList.toggle("move-target", !isSummoning && moveKeys.has(key));
            square.classList.toggle("attack-target", !isSummoning && attackKeys.has(key));
        });
    }

    // ---------- Board sizing, wheel zoom and drag panning ----------
    function updateBoardSize() {
        const viewport = elements.boardViewport;
        if (!viewport) return;
        const baseSize = Math.max(140, Math.floor(Math.min(viewport.clientWidth, viewport.clientHeight) * 0.94));
        gameState.boardBaseSize = baseSize;
        elements.board.style.width = `${baseSize}px`;
        elements.board.style.height = `${baseSize}px`;
        applyBoardTransform();
    }

    function applyBoardTransform() {
        elements.board.style.setProperty("--board-zoom", String(gameState.zoom));
        elements.board.style.setProperty("--pan-x", `${gameState.panX}px`);
        elements.board.style.setProperty("--pan-y", `${gameState.panY}px`);
        elements.zoomLevel.textContent = `${Math.round(gameState.zoom * 100)}%`;
        elements.zoomOutButton.disabled = gameState.zoom <= ZOOM_MIN + 0.001;
        elements.zoomInButton.disabled = gameState.zoom >= ZOOM_MAX - 0.001;
    }

    function zoomAt(nextZoom, clientX, clientY) {
        const rect = elements.boardViewport.getBoundingClientRect();
        const relativeX = clientX - rect.left - rect.width / 2;
        const relativeY = clientY - rect.top - rect.height / 2;
        const bounded = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, nextZoom));
        const ratio = bounded / gameState.zoom;
        gameState.panX = relativeX - (relativeX - gameState.panX) * ratio;
        gameState.panY = relativeY - (relativeY - gameState.panY) * ratio;
        gameState.zoom = bounded;
        applyBoardTransform();
    }

    function zoomByStep(direction) {
        const rect = elements.boardViewport.getBoundingClientRect();
        zoomAt(gameState.zoom + direction * 0.1, rect.left + rect.width / 2, rect.top + rect.height / 2);
    }

    elements.zoomInButton.addEventListener("click", () => zoomByStep(1));
    elements.zoomOutButton.addEventListener("click", () => zoomByStep(-1));
    elements.zoomFitButton.addEventListener("click", () => {
        gameState.zoom = 1;
        gameState.panX = 0;
        gameState.panY = 0;
        applyBoardTransform();
    });

    elements.boardViewport.addEventListener("wheel", event => {
        event.preventDefault();
        const factor = Math.exp(-event.deltaY * 0.0013);
        zoomAt(gameState.zoom * factor, event.clientX, event.clientY);
    }, { passive: false });

    elements.boardViewport.addEventListener("pointerdown", event => {
        if (event.button !== 0) return;
        dragState = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            startPanX: gameState.panX,
            startPanY: gameState.panY,
            moved: false
        };
    });

    window.addEventListener("pointermove", event => {
        if (!dragState || dragState.pointerId !== event.pointerId) return;
        const dx = event.clientX - dragState.startX;
        const dy = event.clientY - dragState.startY;
        if (!dragState.moved && Math.hypot(dx, dy) > 5) {
            dragState.moved = true;
            elements.boardViewport.classList.add("is-panning");
        }
        if (dragState.moved) {
            gameState.panX = dragState.startPanX + dx;
            gameState.panY = dragState.startPanY + dy;
            applyBoardTransform();
        }
    });

    function finishPointer(event) {
        if (!dragState || dragState.pointerId !== event.pointerId) return;
        if (dragState.moved) {
            suppressNextClick = true;
            requestAnimationFrame(() => { suppressNextClick = false; });
        }
        dragState = null;
        elements.boardViewport.classList.remove("is-panning");
    }
    window.addEventListener("pointerup", finishPointer);
    window.addEventListener("pointercancel", finishPointer);
    window.addEventListener("resize", updateBoardSize);
    if ("ResizeObserver" in window) {
        const boardObserver = new ResizeObserver(updateBoardSize);
        boardObserver.observe(elements.boardViewport);
    }

    // ---------- Coins and turn actions ----------
    function updateCoins() {
        elements.whiteCoins.textContent = gameState.coins.WHITE.toLocaleString();
        elements.blackCoins.textContent = gameState.coins.BLACK.toLocaleString();
        renderSummonLists();
    }

    function addCoins(team, amount) {
        if (!isValidTeam(team) || !Number.isSafeInteger(amount) || amount <= 0) return false;
        if (!Number.isSafeInteger(gameState.coins[team] + amount)) return false;
        gameState.coins[team] += amount;
        updateCoins();
        return true;
    }

    function spendCoins(team, amount) {
        if (!isValidTeam(team) || !Number.isSafeInteger(amount) || amount <= 0) return false;
        if (gameState.coins[team] < amount) return false;
        gameState.coins[team] -= amount;
        updateCoins();
        return true;
    }

    function canUseAction(action, team = gameState.currentTurn) {
        if (team !== gameState.currentTurn) return false;
        if (action === "summon") return !gameState.actions.summonUsed;
        if (action === "move") return !gameState.actions.moveUsed;
        return false;
    }

    function useAction(action, team = gameState.currentTurn) {
        if (!canUseAction(action, team)) return false;
        if (action === "summon") gameState.actions.summonUsed = true;
        else if (action === "move") gameState.actions.moveUsed = true;
        else return false;
        updateTurnUI();
        return true;
    }

    function updateTurnUI() {
        elements.currentTurn.textContent = `${gameState.currentTurn} TURN`;
        elements.summonStatus.textContent = `SUMMON: ${gameState.actions.summonUsed ? "USED" : "AVAILABLE"}`;
        elements.moveStatus.textContent = `MOVE / ATTACK: ${gameState.actions.moveUsed ? "USED" : "AVAILABLE"}`;
        renderSummonLists();
    }

    function endTurn() {
        gameState.currentTurn = enemyOf(gameState.currentTurn);
        gameState.actions.summonUsed = false;
        gameState.actions.moveUsed = false;
        gameState.pendingSummon = null;
        gameState.selectedUnitId = null;
        clearUnitInformation();
        updateTurnUI();
        updateBoardHighlights();
        setBoardHint(`${gameState.currentTurn} turn. Open the ${gameState.currentTurn} panel to summon a unit.`);
        window.dispatchEvent(new CustomEvent("nullfield:turnchange", { detail: { currentTurn: gameState.currentTurn } }));
    }

    // ---------- Summoning ----------
    function renderSummonLists() {
        renderSummonList("WHITE", elements.whitePieceList);
        renderSummonList("BLACK", elements.blackPieceList);
    }

    function renderSummonList(team, container) {
        if (!container) return;
        container.innerHTML = "";
        const pieces = Object.values(pieceRegistry);
        if (!pieces.length) {
            const empty = document.createElement("div");
            empty.className = "empty-piece-list";
            empty.textContent = "NO UNITS REGISTERED";
            container.appendChild(empty);
            return;
        }

        for (const piece of pieces) {
            const active = gameState.pendingSummon?.pieceId === piece.id && gameState.pendingSummon?.team === team;
            const affordable = gameState.coins[team] >= piece.cost;
            const canSummon = team === gameState.currentTurn && canUseAction("summon", team) && affordable;
            const button = document.createElement("button");
            button.type = "button";
            button.className = `summon-button${active ? " selected" : ""}`;
            button.disabled = !canSummon;
            button.setAttribute("aria-pressed", String(active));
            const image = imageElement(piece.images?.[team], `${team} ${piece.name}`, "summon-piece-image");
            const info = document.createElement("span");
            info.className = "summon-piece-info";
            const name = document.createElement("strong");
            name.textContent = piece.name;
            const cost = document.createElement("small");
            cost.innerHTML = `COST <b>${Number(piece.cost)}</b>`;
            info.append(name, cost);
            const action = document.createElement("span");
            action.className = "summon-action";
            action.textContent = active ? "SELECTED" : "SUMMON";
            button.append(image, info, action);
            button.addEventListener("click", () => beginSummon(piece.id, team));
            container.appendChild(button);
        }
    }

    function beginSummon(pieceId, team) {
        const piece = getPieceById(pieceId);
        if (!piece || !isValidTeam(team)) return;
        if (team !== gameState.currentTurn) {
            setBoardHint(`It is ${gameState.currentTurn}'s turn.`);
            return;
        }
        if (!canUseAction("summon", team)) {
            setBoardHint("The summon action has already been used this turn.");
            return;
        }
        if (gameState.coins[team] < piece.cost) {
            setBoardHint(`Not enough coins to summon ${piece.name}.`);
            return;
        }
        if (gameState.pendingSummon?.pieceId === pieceId && gameState.pendingSummon?.team === team) {
            gameState.pendingSummon = null;
            renderSummonLists();
            updateBoardHighlights();
            setBoardHint("Summoning cancelled.");
            return;
        }
        gameState.selectedUnitId = null;
        gameState.pendingSummon = { pieceId, team };
        clearUnitInformation();
        renderSummonLists();
        updateBoardHighlights();
        setBoardHint(`${team}: ${piece.name} selected. Click any empty square to summon it.`);
        window.dispatchEvent(new CustomEvent("nullfield:summonstart", { detail: { pieceId, team, cost: piece.cost } }));
    }

    function performSummon(row, col) {
        const pending = gameState.pendingSummon;
        if (!pending) return false;
        if (pending.team !== gameState.currentTurn || !canUseAction("summon", pending.team)) {
            gameState.pendingSummon = null;
            renderSummonLists();
            updateBoardHighlights();
            setBoardHint("The summon action is no longer available.");
            return false;
        }
        if (getUnitAt(row, col)) {
            setBoardHint("That square is occupied. Choose a highlighted empty square.");
            return false;
        }
        const piece = getPieceById(pending.pieceId);
        if (!piece || gameState.coins[pending.team] < piece.cost) return false;
        if (!spendCoins(pending.team, piece.cost)) return false;
        if (!useAction("summon", pending.team)) {
            gameState.coins[pending.team] += piece.cost;
            updateCoins();
            return false;
        }

        const unit = {
            id: gameState.nextUnitId++,
            pieceId: piece.id,
            name: piece.name,
            team: pending.team,
            row, col,
            coordinate: getCoordinate(row, col),
            cost: piece.cost,
            health: piece.health,
            attack: piece.attack,
            movement: piece.movement,
            range: piece.range,
            description: piece.description || "No description available.",
            image: piece.images?.[pending.team] || "",
            movementOffsets: piece.movementOffsets || []
        };
        gameState.units.push(unit);
        gameState.pendingSummon = null;
        gameState.selectedUnitId = unit.id;
        renderUnits();
        showUnitInformation(unit);
        renderSummonLists();
        setBoardHint(`${unit.team} ${unit.name} summoned at ${unit.coordinate}. You may still move or attack this turn.`);
        window.dispatchEvent(new CustomEvent("nullfield:unitsummoned", { detail: { ...unit } }));
        return true;
    }

    // ---------- Unit information ----------
    function clearUnitInformation() {
        gameState.selectedUnitId = null;
        elements.unitTeam.textContent = "NO UNIT SELECTED";
        elements.unitName.textContent = "---";
        elements.unitHealth.textContent = "---";
        elements.unitAttack.textContent = "---";
        elements.unitMovement.textContent = "---";
        elements.unitRange.textContent = "---";
        elements.unitCost.textContent = "---";
        elements.unitDescription.textContent = "Select a unit to view its information.";
        elements.unitImage.innerHTML = "";
        elements.board.querySelectorAll(".selected-unit").forEach(square => square.classList.remove("selected-unit"));
        updateBoardHighlights();
    }

    function showUnitInformation(unit) {
        if (!unit) return;
        elements.unitTeam.textContent = `${unit.team} TEAM`;
        elements.unitName.textContent = unit.name ?? "---";
        elements.unitHealth.textContent = unit.health ?? "---";
        elements.unitAttack.textContent = unit.attack ?? "---";
        elements.unitMovement.textContent = unit.movement ?? "---";
        elements.unitRange.textContent = unit.range ?? "---";
        elements.unitCost.textContent = unit.cost ?? "---";
        elements.unitDescription.textContent = unit.description ?? "No description available.";
        elements.unitImage.innerHTML = "";
        if (unit.image) elements.unitImage.appendChild(imageElement(unit.image, `${unit.team} ${unit.name}`, "unit-info-image"));
    }

    function selectUnit(unit) {
        gameState.pendingSummon = null;
        gameState.selectedUnitId = unit.id;
        renderSummonLists();
        renderUnits();
        showUnitInformation(unit);
        if (unit.team === gameState.currentTurn && canUseAction("move", unit.team)) {
            const targets = getLegalTargets(unit);
            setBoardHint(`${unit.team} ${unit.name} selected at ${unit.coordinate}. Green = move, red = attack.`);
            if (!targets.moves.length && !targets.attacks.length) {
                setBoardHint(`${unit.name} has no available move or attack targets.`);
            }
        } else if (unit.team !== gameState.currentTurn) {
            setBoardHint(`Viewing ${unit.team} ${unit.name} at ${unit.coordinate}. Only ${gameState.currentTurn} units can act now.`);
        } else {
            setBoardHint("The move / attack action has already been used this turn.");
        }
    }

    // ---------- Movement and attacks ----------
    function containsPosition(list, row, col) {
        return list.some(pos => pos.row === row && pos.col === col);
    }

    function performMoveOrAttack(unit, row, col) {
        if (!unit || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) return false;
        const target = getUnitAt(row, col);
        const legal = getLegalTargets(unit);

        if (!target && containsPosition(legal.moves, row, col)) {
            if (!useAction("move", unit.team)) return false;
            const from = unit.coordinate;
            unit.row = row;
            unit.col = col;
            unit.coordinate = getCoordinate(row, col);
            renderUnits();
            showUnitInformation(unit);
            setBoardHint(`${unit.team} ${unit.name} moved from ${from} to ${unit.coordinate}.`);
            window.dispatchEvent(new CustomEvent("nullfield:unitmoved", { detail: { unit: { ...unit }, from, to: unit.coordinate } }));
            return true;
        }

        if (target && target.team !== unit.team && containsPosition(legal.attacks, row, col)) {
            if (!useAction("move", unit.team)) return false;
            const damage = Math.max(0, Number(unit.attack) || 0);
            target.health -= damage;
            const wasDestroyed = target.health <= 0;
            if (wasDestroyed) gameState.units = gameState.units.filter(candidate => candidate.id !== target.id);
            renderUnits();
            showUnitInformation(unit);
            setBoardHint(`${unit.team} ${unit.name} attacked ${target.team} ${target.name} at ${target.coordinate} for ${damage} damage${wasDestroyed ? " — unit destroyed" : ` — ${target.health} HP left`}.`);
            window.dispatchEvent(new CustomEvent("nullfield:unitattacked", {
                detail: { attacker: { ...unit }, target: { ...target }, damage, destroyed: wasDestroyed }
            }));
            return true;
        }
        return false;
    }

    elements.board.addEventListener("click", event => {
        if (suppressNextClick) return;
        const square = event.target.closest(".board-square");
        if (!square || !elements.board.contains(square)) return;
        const row = Number(square.dataset.row);
        const col = Number(square.dataset.col);
        const coordinate = square.dataset.coordinate;

        if (gameState.pendingSummon) {
            performSummon(row, col);
            return;
        }

        const selected = getSelectedUnit();
        if (selected && selected.team === gameState.currentTurn && canUseAction("move", selected.team)) {
            const legal = getLegalTargets(selected);
            if (containsPosition(legal.moves, row, col) || containsPosition(legal.attacks, row, col)) {
                performMoveOrAttack(selected, row, col);
                return;
            }
        }

        const clickedUnit = getUnitAt(row, col);
        if (clickedUnit) {
            if (clickedUnit.team === gameState.currentTurn || !selected) {
                selectUnit(clickedUnit);
            } else if (selected.team === gameState.currentTurn && clickedUnit.team !== selected.team) {
                setBoardHint(`${clickedUnit.name} is outside ${selected.name}'s attack range. Choose a red square.`);
            } else {
                selectUnit(clickedUnit);
            }
        } else if (selected) {
            gameState.selectedUnitId = null;
            renderUnits();
            clearUnitInformation();
            setBoardHint(`${coordinate} is empty. Select another unit or open a team panel.`);
        } else {
            setBoardHint(`${coordinate} is empty.`);
        }

        window.dispatchEvent(new CustomEvent("nullfield:squareclick", { detail: { row, col, coordinate } }));
    });

    // ---------- Restart and public API ----------
    function resetGame() {
        if (!window.confirm("Are you sure you want to restart the game?")) return;
        gameState.currentTurn = "WHITE";
        gameState.coins.WHITE = INITIAL_COINS;
        gameState.coins.BLACK = INITIAL_COINS;
        gameState.actions.summonUsed = false;
        gameState.actions.moveUsed = false;
        gameState.units = [];
        gameState.nextUnitId = 1;
        gameState.pendingSummon = null;
        gameState.selectedUnitId = null;
        gameState.zoom = 1;
        gameState.panX = 0;
        gameState.panY = 0;
        createBoard();
        updateCoins();
        updateTurnUI();
        clearUnitInformation();
        closeAllPanels();
        setBoardHint("Game restarted. Both teams start with 5 coins.");
        window.dispatchEvent(new CustomEvent("nullfield:reset"));
    }

    elements.endTurnButton.addEventListener("click", endTurn);
    elements.restartButton.addEventListener("click", resetGame);

    window.NULLFIELD = {
        getState() {
            return {
                currentTurn: gameState.currentTurn,
                coins: { ...gameState.coins },
                actions: { ...gameState.actions },
                units: gameState.units.map(unit => ({ ...unit })),
                pendingSummon: gameState.pendingSummon ? { ...gameState.pendingSummon } : null,
                zoom: gameState.zoom,
                pan: { x: gameState.panX, y: gameState.panY }
            };
        },
        addCoins,
        spendCoins,
        canUseAction,
        useAction,
        endTurn,
        beginSummon,
        showUnitInformation,
        clearUnitInformation,
        getPiece: getPieceById
    };

    // ---------- Initialize ----------
    function initializeGame() {
        createBoard();
        updateCoins();
        updateTurnUI();
        clearUnitInformation();
        setBoardHint("Open WHITE or BLACK to summon. Select a unit to see green move and red attack squares.");
        console.log("NULLFIELD initialized.");
    }

    initializeGame();
})();
