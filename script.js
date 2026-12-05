/* =========================================
   NULLFIELD
   Main Game System
   ========================================= */

(() => {
    "use strict";

    // ========================================
    // 1. GAME SETTINGS
    // ========================================

    const BOARD_SIZE = 20;
    const INITIAL_COINS = 5;
    const ZOOM_MIN = 0.7;
    const ZOOM_MAX = 1.6;
    const ZOOM_STEP = 0.1;

    // ========================================
    // 2. GAME STATE
    // ========================================

    const gameState = {
        currentTurn: "WHITE",
        coins: {
            WHITE: INITIAL_COINS,
            BLACK: INITIAL_COINS
        },
        actions: {
            summonUsed: false,
            moveUsed: false
        },
        units: [],
        nextUnitId: 1,
        pendingSummon: null,
        selectedUnitId: null,
        zoom: 1
    };

    // ========================================
    // 3. HTML ELEMENTS
    // ========================================

    const elements = {
        board: document.getElementById("chessboard"),
        boardViewport: document.getElementById("board-viewport"),
        boardHint: document.getElementById("board-hint"),
        currentTurn: document.getElementById("current-turn"),
        whiteCoins: document.getElementById("white-coins"),
        blackCoins: document.getElementById("black-coins"),
        whitePanel: document.getElementById("white-panel"),
        blackPanel: document.getElementById("black-panel"),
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
        unitImage: document.getElementById("unit-image")
    };

    const pieceRegistry = window.NULLFIELD_PIECES || {};

    // ========================================
    // 4. BASIC HELPERS
    // ========================================

    function isValidTeam(team) {
        return team === "WHITE" || team === "BLACK";
    }

    function getPieceById(pieceId) {
        return Object.values(pieceRegistry).find(piece => piece.id === pieceId) || null;
    }

    function getUnitAt(row, col) {
        return gameState.units.find(unit => unit.row === row && unit.col === col) || null;
    }

    function getCoordinate(row, col) {
        return `${String.fromCharCode(65 + col)}${BOARD_SIZE - row}`;
    }

    function setBoardHint(message) {
        elements.boardHint.textContent = message;
    }

    // ========================================
    // 5. BOARD GENERATION AND RENDERING
    // ========================================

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
        updateBoardHighlights();
        requestAnimationFrame(updateBoardSize);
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

            const image = document.createElement("img");
            image.className = "board-piece-image";
            image.src = unit.image;
            image.alt = `${unit.team} ${unit.name}`;
            image.draggable = false;
            square.appendChild(image);
            square.classList.add("occupied");
            square.setAttribute("aria-label", `${unit.coordinate}, ${unit.team} ${unit.name}`);

            if (unit.id === gameState.selectedUnitId) {
                square.classList.add("selected-unit");
            }
        }

        updateBoardHighlights();
    }

    function updateBoardHighlights() {
        const isSummoning = Boolean(gameState.pendingSummon);
        elements.board.querySelectorAll(".board-square").forEach(square => {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            const occupied = Boolean(getUnitAt(row, col));
            square.classList.toggle("summon-target", isSummoning && !occupied);
        });
    }

    // ========================================
    // 6. RESPONSIVE BOARD ZOOM
    // ========================================

    function updateBoardSize() {
        const viewport = elements.boardViewport;
        if (!viewport) return;

        const availableWidth = Math.max(120, viewport.clientWidth - 10);
        const availableHeight = Math.max(120, viewport.clientHeight - 10);
        const fitSize = Math.max(120, Math.floor(Math.min(availableWidth, availableHeight)));
        const boardSize = Math.floor(fitSize * gameState.zoom);

        elements.board.style.width = `${boardSize}px`;
        elements.board.style.height = `${boardSize}px`;
        viewport.classList.toggle("overflow-x", boardSize > availableWidth);
        viewport.classList.toggle("overflow-y", boardSize > availableHeight);
        elements.zoomLevel.textContent = `${Math.round(gameState.zoom * 100)}%`;
        elements.zoomOutButton.disabled = gameState.zoom <= ZOOM_MIN;
        elements.zoomInButton.disabled = gameState.zoom >= ZOOM_MAX;
    }

    function changeZoom(amount) {
        const nextZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, gameState.zoom + amount));
        gameState.zoom = Math.round(nextZoom * 10) / 10;
        updateBoardSize();
    }

    // ========================================
    // 7. COIN SYSTEM
    // ========================================

    function updateCoins() {
        elements.whiteCoins.textContent = gameState.coins.WHITE.toLocaleString();
        elements.blackCoins.textContent = gameState.coins.BLACK.toLocaleString();
        renderSummonLists();
    }

    function addCoins(team, amount) {
        if (!isValidTeam(team)) return false;
        if (!Number.isSafeInteger(amount) || amount <= 0) return false;
        if (!Number.isSafeInteger(gameState.coins[team] + amount)) return false;

        gameState.coins[team] += amount;
        updateCoins();
        return true;
    }

    function spendCoins(team, amount) {
        if (!isValidTeam(team)) return false;
        if (!Number.isSafeInteger(amount) || amount <= 0) return false;
        if (gameState.coins[team] < amount) return false;

        gameState.coins[team] -= amount;
        updateCoins();
        return true;
    }

    // ========================================
    // 8. TURN AND ACTION SYSTEM
    // ========================================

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
        const turn = gameState.currentTurn;
        elements.currentTurn.textContent = `${turn} TURN`;
        elements.whitePanel.classList.toggle("active-team", turn === "WHITE");
        elements.blackPanel.classList.toggle("active-team", turn === "BLACK");

        elements.summonStatus.textContent = `SUMMON: ${gameState.actions.summonUsed ? "USED" : "AVAILABLE"}`;
        elements.moveStatus.textContent = `MOVE: ${gameState.actions.moveUsed ? "USED" : "AVAILABLE"}`;
        elements.endTurnButton.disabled = false;
        renderSummonLists();
    }

    function endTurn() {
        gameState.currentTurn = gameState.currentTurn === "WHITE" ? "BLACK" : "WHITE";
        gameState.actions.summonUsed = false;
        gameState.actions.moveUsed = false;
        gameState.pendingSummon = null;
        gameState.selectedUnitId = null;

        clearUnitInformation();
        updateTurnUI();
        updateBoardHighlights();
        setBoardHint(`${gameState.currentTurn} turn. Select a unit to summon, or inspect a unit on the board.`);

        window.dispatchEvent(new CustomEvent("nullfield:turnchange", {
            detail: { currentTurn: gameState.currentTurn }
        }));
    }

    // ========================================
    // 9. SUMMON SYSTEM
    // ========================================

    function renderSummonLists() {
        renderSummonList("WHITE", elements.whitePieceList);
        renderSummonList("BLACK", elements.blackPieceList);
    }

    function renderSummonList(team, container) {
        if (!container) return;
        container.innerHTML = "";

        const pieces = Object.values(pieceRegistry);
        if (pieces.length === 0) {
            const empty = document.createElement("div");
            empty.className = "empty-piece-list";
            empty.textContent = "NO UNITS";
            container.appendChild(empty);
            return;
        }

        for (const piece of pieces) {
            const button = document.createElement("button");
            const active = gameState.pendingSummon?.team === team &&
                gameState.pendingSummon?.pieceId === piece.id;
            const affordable = gameState.coins[team] >= piece.cost;
            const canSummon = team === gameState.currentTurn &&
                canUseAction("summon", team) && affordable;

            button.type = "button";
            button.className = `summon-button${active ? " selected" : ""}`;
            button.disabled = !canSummon;
            button.setAttribute("aria-pressed", String(active));
            button.innerHTML = `
                <img class="summon-piece-image" src="${piece.images[team]}" alt="" draggable="false">
                <span class="summon-piece-info">
                    <strong>${escapeHTML(piece.name)}</strong>
                    <small>COST <b>${piece.cost}</b></small>
                </span>
                <span class="summon-action">${active ? "SELECTED" : "SUMMON"}</span>
            `;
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

        gameState.pendingSummon = { pieceId, team };
        renderSummonLists();
        updateBoardHighlights();
        setBoardHint(`${team}: ${piece.name} selected. Click an empty square on the board to summon it.`);

        window.dispatchEvent(new CustomEvent("nullfield:summonstart", {
            detail: { pieceId, team, cost: piece.cost }
        }));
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
            setBoardHint("That square is occupied. Choose an empty square.");
            return false;
        }

        const piece = getPieceById(pending.pieceId);
        if (!piece || gameState.coins[pending.team] < piece.cost) {
            gameState.pendingSummon = null;
            renderSummonLists();
            updateBoardHighlights();
            setBoardHint("Unable to summon this unit. Check the piece and coin balance.");
            return false;
        }

        if (!spendCoins(pending.team, piece.cost)) return false;
        if (!useAction("summon", pending.team)) {
            // This should not occur after the checks above, but avoid a free unit if state changes.
            gameState.coins[pending.team] += piece.cost;
            updateCoins();
            return false;
        }

        const unit = {
            id: gameState.nextUnitId++,
            pieceId: piece.id,
            name: piece.name,
            team: pending.team,
            row,
            col,
            coordinate: getCoordinate(row, col),
            cost: piece.cost,
            health: piece.health,
            attack: piece.attack,
            movement: piece.movement,
            range: piece.range,
            description: piece.description || "No description available.",
            image: piece.images[pending.team],
            movementOffsets: piece.movementOffsets
        };

        gameState.units.push(unit);
        gameState.pendingSummon = null;
        gameState.selectedUnitId = unit.id;

        renderUnits();
        showUnitInformation(unit);
        renderSummonLists();
        setBoardHint(`${unit.team} ${unit.name} summoned at ${unit.coordinate}.`);

        window.dispatchEvent(new CustomEvent("nullfield:unitsummoned", {
            detail: { ...unit }
        }));

        return true;
    }

    // ========================================
    // 10. UNIT INFORMATION
    // ========================================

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

        if (unit.image) {
            const image = document.createElement("img");
            image.src = unit.image;
            image.alt = unit.name ?? "Unit";
            image.draggable = false;
            elements.unitImage.appendChild(image);
        }
    }

    // ========================================
    // 11. BOARD INTERACTION
    // ========================================

    elements.board.addEventListener("click", event => {
        const square = event.target.closest(".board-square");
        if (!square || !elements.board.contains(square)) return;

        const row = Number(square.dataset.row);
        const col = Number(square.dataset.col);
        const squareData = {
            row,
            col,
            coordinate: square.dataset.coordinate
        };

        if (gameState.pendingSummon) {
            performSummon(row, col);
        } else {
            const unit = getUnitAt(row, col);
            if (unit) {
                gameState.selectedUnitId = unit.id;
                renderUnits();
                showUnitInformation(unit);
                setBoardHint(`${unit.team} ${unit.name} at ${unit.coordinate}.`);
            } else {
                clearUnitInformation();
                setBoardHint(`${squareData.coordinate} is empty.`);
            }
        }

        window.dispatchEvent(new CustomEvent("nullfield:squareclick", {
            detail: squareData
        }));
    });

    // ========================================
    // 12. RESET AND CONTROLS
    // ========================================

    function resetGame() {
        const confirmed = window.confirm("Are you sure you want to restart the game?");
        if (!confirmed) return;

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

        createBoard();
        updateCoins();
        updateTurnUI();
        clearUnitInformation();
        setBoardHint("Game restarted. Each team starts with 5 coins.");

        window.dispatchEvent(new CustomEvent("nullfield:reset"));
    }

    elements.endTurnButton.addEventListener("click", endTurn);
    elements.restartButton.addEventListener("click", resetGame);
    elements.zoomOutButton.addEventListener("click", () => changeZoom(-ZOOM_STEP));
    elements.zoomInButton.addEventListener("click", () => changeZoom(ZOOM_STEP));
    elements.zoomFitButton.addEventListener("click", () => {
        gameState.zoom = 1;
        updateBoardSize();
        elements.boardViewport.scrollTo({ top: 0, left: 0, behavior: "smooth" });
    });

    window.addEventListener("resize", updateBoardSize);
    if ("ResizeObserver" in window) {
        const boardObserver = new ResizeObserver(updateBoardSize);
        boardObserver.observe(elements.boardViewport);
    }

    // ========================================
    // 13. PUBLIC GAME API
    // ========================================

    window.NULLFIELD = {
        getState() {
            return {
                currentTurn: gameState.currentTurn,
                coins: { ...gameState.coins },
                actions: { ...gameState.actions },
                units: gameState.units.map(unit => ({ ...unit })),
                pendingSummon: gameState.pendingSummon ? { ...gameState.pendingSummon } : null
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

    // ========================================
    // 14. UTILITIES AND INITIALIZATION
    // ========================================

    function escapeHTML(value) {
        return String(value).replace(/[&<>"']/g, character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]);
    }

    function initializeGame() {
        createBoard();
        updateCoins();
        updateTurnUI();
        clearUnitInformation();
        setBoardHint("WHITE turn. Select Inn in the left panel, then click an empty square to summon it.");
        console.log("NULLFIELD initialized.");
    }

    initializeGame();
})();
