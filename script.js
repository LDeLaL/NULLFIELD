/* =========================================
   NULLFIELD - Main Game System
   Movement, attacks, summons, pointer tooltips and board navigation
   ========================================= */
(() => {
    "use strict";

    const BOARD_SIZE = 20;
    const INITIAL_COINS = 5;
    const DEPLOYMENT_DEPTH = 7;
    const MAX_ACTIONS_PER_TURN = 2;
    const ZOOM_MIN = 0.4;
    const ZOOM_MAX = 4;

    const gameState = {
        currentTurn: "WHITE",
        coins: { WHITE: INITIAL_COINS, BLACK: INITIAL_COINS },
        actions: { summonCount: 0, moveCount: 0, totalCount: 0 },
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
        boardStatus: document.getElementById("board-status"),
        currentTurn: document.getElementById("current-turn"),
        turnIndicator: document.getElementById("turn-indicator"),
        turnActions: document.getElementById("turn-actions"),
        whiteCoins: document.getElementById("white-coins"),
        blackCoins: document.getElementById("black-coins"),
        whitePieceList: document.getElementById("white-piece-list"),
        blackPieceList: document.getElementById("black-piece-list"),
        restartButton: document.getElementById("restart-button"),
        tooltip: document.getElementById("unit-tooltip"),
        tooltipName: document.getElementById("tooltip-name"),
        tooltipTeam: document.getElementById("tooltip-team"),
        tooltipHealth: document.getElementById("tooltip-health"),
        tooltipAttack: document.getElementById("tooltip-attack"),
        tooltipMovement: document.getElementById("tooltip-movement"),
        tooltipRange: document.getElementById("tooltip-range"),
        tooltipCost: document.getElementById("tooltip-cost"),
        tooltipDescription: document.getElementById("tooltip-description")
    };

    const pieceRegistry = window.NULLFIELD_PIECES || {};
    let dragState = null;
    let suppressNextClick = false;
    let tooltipOwner = null;
    let tooltipPointer = { x: 0, y: 0 };
    let tooltipHideTimer = null;

    // ---------- Basic helpers ----------
    const isValidTeam = team => team === "WHITE" || team === "BLACK";
    const enemyOf = team => team === "WHITE" ? "BLACK" : "WHITE";
    const getPieceById = pieceId => Object.values(pieceRegistry).find(piece => piece.id === pieceId) || null;
    const getUnitAt = (row, col) => gameState.units.find(unit => unit.row === row && unit.col === col) || null;
    const getSelectedUnit = () => gameState.units.find(unit => unit.id === gameState.selectedUnitId) || null;
    const getCoordinate = (row, col) => `${String.fromCharCode(65 + col)}${BOARD_SIZE - row}`;
    const inBounds = (row, col) => row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;

    function setBoardHint(message) {
        if (elements.boardStatus) elements.boardStatus.textContent = message;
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

    function isDeploymentSquare(team, row) {
        if (team === "WHITE") return row >= BOARD_SIZE - DEPLOYMENT_DEPTH;
        if (team === "BLACK") return row < DEPLOYMENT_DEPTH;
        return false;
    }

    // ---------- Pointer-following unit information ----------
    function hideUnitTooltip() {
        tooltipOwner = null;
        elements.tooltip.classList.remove("is-visible");
        if (tooltipHideTimer) window.clearTimeout(tooltipHideTimer);
        tooltipHideTimer = window.setTimeout(() => {
            if (!tooltipOwner) elements.tooltip.hidden = true;
            tooltipHideTimer = null;
        }, 140);
    }

    function positionUnitTooltip(clientX, clientY) {
        if (elements.tooltip.hidden) return;
        tooltipPointer = { x: clientX, y: clientY };
        const gap = 14;
        const rect = elements.tooltip.getBoundingClientRect();
        let left = clientX + gap;
        let top = clientY + gap;
        if (left + rect.width > window.innerWidth - 8) left = clientX - rect.width - gap;
        if (top + rect.height > window.innerHeight - 8) top = clientY - rect.height - gap;
        left = Math.max(8, Math.min(left, window.innerWidth - rect.width - 8));
        top = Math.max(8, Math.min(top, window.innerHeight - rect.height - 8));
        elements.tooltip.style.left = `${left}px`;
        elements.tooltip.style.top = `${top}px`;
    }

    function showUnitTooltip(entity, team, x, y, ownerKey) {
        if (!entity) return;
        tooltipOwner = ownerKey;
        elements.tooltipName.textContent = entity.name || "Unknown unit";
        elements.tooltipTeam.textContent = `${team || "NEUTRAL"} TEAM`;
        elements.tooltipTeam.dataset.team = team || "NEUTRAL";
        elements.tooltipHealth.textContent = entity.health ?? "—";
        elements.tooltipAttack.textContent = entity.attack ?? "—";
        elements.tooltipMovement.textContent = entity.movement ?? "—";
        elements.tooltipRange.textContent = entity.range ?? "—";
        elements.tooltipCost.textContent = entity.cost ?? "—";
        elements.tooltipDescription.textContent = entity.description || "No description available.";
        if (tooltipHideTimer) {
            window.clearTimeout(tooltipHideTimer);
            tooltipHideTimer = null;
        }
        elements.tooltip.hidden = false;
        requestAnimationFrame(() => {
            if (tooltipOwner === ownerKey) elements.tooltip.classList.add("is-visible");
        });
        positionUnitTooltip(x, y);
    }

    function bindBoardHover() {
        elements.board.addEventListener("pointerover", event => {
            const square = event.target.closest(".board-square");
            if (!square) return;
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            const unit = getUnitAt(row, col);
            if (!unit) {
                if (tooltipOwner?.startsWith("board:")) hideUnitTooltip();
                return;
            }
            showUnitTooltip(unit, unit.team, event.clientX, event.clientY, `board:${unit.id}`);
        });

        elements.board.addEventListener("pointermove", event => {
            if (!elements.tooltip.hidden && tooltipOwner?.startsWith("board:")) {
                positionUnitTooltip(event.clientX, event.clientY);
            }
        });

        elements.board.addEventListener("pointerout", event => {
            const fromSquare = event.target.closest(".board-square");
            if (!fromSquare) return;
            const toSquare = event.relatedTarget?.closest?.(".board-square");
            if (toSquare && elements.board.contains(toSquare)) return;
            if (tooltipOwner?.startsWith("board:")) hideUnitTooltip();
        });

        for (const list of [elements.whitePieceList, elements.blackPieceList]) {
            list.addEventListener("pointerover", event => {
                const button = event.target.closest(".summon-button");
                if (!button || !list.contains(button)) return;
                const piece = getPieceById(button.dataset.pieceId);
                if (!piece) return;
                showUnitTooltip(piece, button.dataset.team, event.clientX, event.clientY, `summon:${button.dataset.team}:${piece.id}`);
            });
            list.addEventListener("pointermove", event => {
                if (!elements.tooltip.hidden && tooltipOwner?.startsWith("summon:")) {
                    positionUnitTooltip(event.clientX, event.clientY);
                }
            });
            list.addEventListener("pointerout", event => {
                const fromButton = event.target.closest(".summon-button");
                if (!fromButton) return;
                const toButton = event.relatedTarget?.closest?.(".summon-button");
                if (toButton && list.contains(toButton)) return;
                if (tooltipOwner?.startsWith("summon:")) hideUnitTooltip();
            });
        }
    }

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

    function renderUnits(animation = null) {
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

            if (animation?.unitId === unit.id) {
                if (animation.type === "summon") {
                    image.classList.add("unit-summon-in");
                    image.addEventListener("animationend", () => image.classList.remove("unit-summon-in"), { once: true });
                } else if (animation.type === "move" && typeof image.animate === "function") {
                    const fromSquare = elements.board.querySelector(
                        `.board-square[data-row="${animation.fromRow}"][data-col="${animation.fromCol}"]`
                    );
                    const fromRect = animation.fromRect || fromSquare?.getBoundingClientRect();
                    const toRect = image.getBoundingClientRect();
                    if (fromRect && toRect) {
                        const dx = fromRect.left - toRect.left;
                        const dy = fromRect.top - toRect.top;
                        image.animate([
                            { transform: `translate(${dx}px, ${dy}px) scale(.88)`, opacity: .72 },
                            { transform: "translate(0, 0) scale(1.04)", opacity: 1, offset: .78 },
                            { transform: "translate(0, 0) scale(1)", opacity: 1 }
                        ], {
                            duration: 240,
                            easing: "cubic-bezier(.2,.75,.25,1)"
                        });
                    }
                }
            }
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
            if (!occupant) {
                moves.push(pos);
            } else if (occupant.team === enemyOf(unit.team) &&
                attackSet.some(target => target.row === pos.row && target.col === pos.col)) {
                // A square in both ranges is represented by both classes and gets a split-color marker.
                moves.push(pos);
                attacks.push(pos);
            }
        }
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
        const pending = gameState.pendingSummon;

        elements.board.querySelectorAll(".board-square").forEach(square => {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            const key = `${row},${col}`;
            const occupied = Boolean(getUnitAt(row, col));
            const validSummonSquare = pending && isDeploymentSquare(pending.team, row);
            square.classList.toggle("summon-target", Boolean(validSummonSquare && !occupied));
            square.classList.toggle("move-target", !pending && moveKeys.has(key));
            square.classList.toggle("attack-target", !pending && attackKeys.has(key));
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
        // Keep the unit tooltip visually in step with the board's zoom level.
        elements.tooltip.style.setProperty("--tooltip-scale", String(gameState.zoom));
        if (!elements.tooltip.hidden) {
            positionUnitTooltip(tooltipPointer.x, tooltipPointer.y);
        }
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

    function animateCoinChange(team) {
        const value = team === "WHITE" ? elements.whiteCoins : elements.blackCoins;
        const panel = value?.closest(".coin-display");
        if (!panel) return;
        panel.classList.remove("coin-change");
        // Restart the CSS animation so rapid rewards/spending still produce feedback.
        void panel.offsetWidth;
        panel.classList.add("coin-change");
    }

    function addCoins(team, amount) {
        if (!isValidTeam(team) || !Number.isSafeInteger(amount) || amount <= 0) return false;
        if (!Number.isSafeInteger(gameState.coins[team] + amount)) return false;
        gameState.coins[team] += amount;
        updateCoins();
        animateCoinChange(team);
        return true;
    }

    function spendCoins(team, amount) {
        if (!isValidTeam(team) || !Number.isSafeInteger(amount) || amount <= 0) return false;
        if (gameState.coins[team] < amount) return false;
        gameState.coins[team] -= amount;
        updateCoins();
        animateCoinChange(team);
        return true;
    }

    function canUseAction(action, team = gameState.currentTurn) {
        if (team !== gameState.currentTurn) return false;
        if (action !== "summon" && action !== "move") return false;
        // Summons and moves share one pool: any two actions end the turn.
        return gameState.actions.totalCount < MAX_ACTIONS_PER_TURN;
    }

    function useAction(action, team = gameState.currentTurn) {
        if (!canUseAction(action, team)) return false;
        if (action === "summon") gameState.actions.summonCount += 1;
        else if (action === "move") gameState.actions.moveCount += 1;
        else return false;
        gameState.actions.totalCount += 1;
        updateTurnUI();
        return true;
    }

    function updateTurnUI() {
        elements.currentTurn.textContent = `${gameState.currentTurn} TURN`;
        elements.turnIndicator.classList.toggle("black-turn", gameState.currentTurn === "BLACK");
        elements.turnActions.textContent = `ACTIONS ${gameState.actions.totalCount}/${MAX_ACTIONS_PER_TURN} · SUMMON ${gameState.actions.summonCount} · MOVE ${gameState.actions.moveCount}`;
        renderSummonLists();
    }

    function endTurn() {
        gameState.currentTurn = enemyOf(gameState.currentTurn);
        gameState.actions.summonCount = 0;
        gameState.actions.moveCount = 0;
        gameState.actions.totalCount = 0;
        gameState.pendingSummon = null;
        gameState.selectedUnitId = null;
        hideUnitTooltip();
        // Clear the selection without rebuilding piece images, so the last action's
        // summon/movement animation can finish even when it also ends the turn.
        elements.board.querySelectorAll(".selected-unit").forEach(square => square.classList.remove("selected-unit"));
        updateBoardHighlights();
        updateTurnUI();
        setBoardHint(`${gameState.currentTurn} turn. Summon a unit or select one to move or attack.`);
        window.dispatchEvent(new CustomEvent("nullfield:turnchange", { detail: { currentTurn: gameState.currentTurn } }));
    }

    function finishTurnIfReady() {
        if (gameState.actions.totalCount >= MAX_ACTIONS_PER_TURN) {
            endTurn();
            return true;
        }
        return false;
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
            button.dataset.pieceId = piece.id;
            button.dataset.team = team;
            button.setAttribute("aria-pressed", String(active));
            const image = imageElement(piece.images?.[team], `${team} ${piece.name}`, "summon-piece-image");
            const info = document.createElement("span");
            info.className = "summon-piece-info";
            const name = document.createElement("strong");
            name.textContent = piece.name;
            const cost = document.createElement("small");
            cost.textContent = `COST ${Number(piece.cost)}`;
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
            setBoardHint(`You have used all ${MAX_ACTIONS_PER_TURN} actions this turn.`);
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
        hideUnitTooltip();
        renderSummonLists();
        updateBoardHighlights();
        setBoardHint(`${team}: ${piece.name} selected. Place it within your first 7 rows from your side.`);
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
        if (!isDeploymentSquare(pending.team, row)) {
            setBoardHint(`${pending.team} units can only be placed within the first 7 rows from their side.`);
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
        renderUnits({ type: "summon", unitId: unit.id });
        renderSummonLists();
        setBoardHint(`${unit.team} ${unit.name} summoned at ${unit.coordinate}. Actions ${gameState.actions.totalCount}/${MAX_ACTIONS_PER_TURN} (summon ${gameState.actions.summonCount}, move/attack ${gameState.actions.moveCount}).`);
        window.dispatchEvent(new CustomEvent("nullfield:unitsummoned", { detail: { ...unit } }));
        finishTurnIfReady();
        return true;
    }

    // ---------- Unit selection, movement and attacks ----------
    function selectUnit(unit) {
        gameState.pendingSummon = null;
        gameState.selectedUnitId = unit.id;
        renderSummonLists();
        renderUnits();
        if (unit.team === gameState.currentTurn && canUseAction("move", unit.team)) {
            const targets = getLegalTargets(unit);
            setBoardHint(`${unit.team} ${unit.name} selected at ${unit.coordinate}. Purple = move, red = attack, split = both.`);
            if (!targets.moves.length && !targets.attacks.length) {
                setBoardHint(`${unit.name} has no available move or attack targets.`);
            }
        } else if (unit.team !== gameState.currentTurn) {
            setBoardHint(`Viewing ${unit.team} ${unit.name} at ${unit.coordinate}. Only ${gameState.currentTurn} units can act now.`);
        } else {
            setBoardHint(`You have used all ${MAX_ACTIONS_PER_TURN} actions this turn.`);
        }
    }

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
            const fromRow = unit.row;
            const fromCol = unit.col;
            const fromSquare = elements.board.querySelector(
                `.board-square[data-row="${fromRow}"][data-col="${fromCol}"]`
            );
            const fromRect = fromSquare?.getBoundingClientRect();
            unit.row = row;
            unit.col = col;
            unit.coordinate = getCoordinate(row, col);
            renderUnits({ type: "move", unitId: unit.id, fromRow, fromCol, fromRect });
            setBoardHint(`${unit.team} ${unit.name} moved from ${from} to ${unit.coordinate}.`);
            window.dispatchEvent(new CustomEvent("nullfield:unitmoved", { detail: { unit: { ...unit }, from, to: unit.coordinate } }));
            finishTurnIfReady();
            return true;
        }

        if (target && target.team !== unit.team && containsPosition(legal.attacks, row, col)) {
            if (!useAction("move", unit.team)) return false;
            const damage = Math.max(0, Number(unit.attack) || 0);
            target.health -= damage;
            const wasDestroyed = target.health <= 0;
            if (wasDestroyed) {
                gameState.units = gameState.units.filter(candidate => candidate.id !== target.id);
                addCoins(unit.team, 1);
            }
            renderUnits();
            setBoardHint(`${unit.team} ${unit.name} attacked ${target.team} ${target.name} at ${target.coordinate} for ${damage} damage${wasDestroyed ? " — unit destroyed, +1 coin" : ` — ${target.health} HP left`}.`);
            window.dispatchEvent(new CustomEvent("nullfield:unitattacked", {
                detail: { attacker: { ...unit }, target: { ...target }, damage, destroyed: wasDestroyed, coinReward: wasDestroyed ? 1 : 0 }
            }));
            finishTurnIfReady();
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
                setBoardHint(`${clickedUnit.name} is outside ${selected.name}'s attack range. Choose a red or split-color square.`);
            } else {
                selectUnit(clickedUnit);
            }
        } else if (selected) {
            gameState.selectedUnitId = null;
            renderUnits();
            setBoardHint(`${coordinate} is empty. Select another unit or summon from a side panel.`);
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
        gameState.actions.summonCount = 0;
        gameState.actions.moveCount = 0;
        gameState.actions.totalCount = 0;
        gameState.units = [];
        gameState.nextUnitId = 1;
        gameState.pendingSummon = null;
        gameState.selectedUnitId = null;
        gameState.zoom = 1;
        gameState.panX = 0;
        gameState.panY = 0;
        hideUnitTooltip();
        createBoard();
        updateCoins();
        updateTurnUI();
        setBoardHint(`Game restarted. Each turn allows ${MAX_ACTIONS_PER_TURN} total actions: any mix of summons and moves/attacks.`);
        window.dispatchEvent(new CustomEvent("nullfield:reset"));
    }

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
        getPiece: getPieceById
    };

    // ---------- Initialize ----------
    function initializeGame() {
        bindBoardHover();
        createBoard();
        updateCoins();
        updateTurnUI();
        setBoardHint(`White deploys in the bottom 7 rows; Black deploys in the top 7 rows. Each turn allows ${MAX_ACTIONS_PER_TURN} total actions: any mix of summons and moves/attacks.`);
        console.log("NULLFIELD initialized.");
    }

    initializeGame();
})();
