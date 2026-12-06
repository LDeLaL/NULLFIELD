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
        phase: "SETUP", // SETUP -> PLAY -> GAME_OVER
        gameOver: null,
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
        tooltipDescription: document.getElementById("tooltip-description"),
        tooltipAbilityButton: document.getElementById("tooltip-ability-button")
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
        // Allow enough time to move from the hovered unit/summon button to the
        // floating tooltip, even when the browser reports a null relatedTarget.
        if (tooltipHideTimer) window.clearTimeout(tooltipHideTimer);
        tooltipHideTimer = window.setTimeout(() => {
            tooltipHideTimer = null;

            // Keep every tooltip open while the pointer is over any part of it.
            if (elements.tooltip.matches(":hover")) return;

            const closingOwner = tooltipOwner;
            elements.tooltip.classList.remove("is-visible");
            tooltipHideTimer = window.setTimeout(() => {
                tooltipHideTimer = null;
                if (tooltipOwner === closingOwner && !elements.tooltip.matches(":hover")) {
                    tooltipOwner = null;
                    elements.tooltip.hidden = true;
                } else if (tooltipOwner) {
                    // The pointer returned or another unit took ownership during
                    // the fade-out. Restore visibility instead of hiding it.
                    elements.tooltip.classList.add("is-visible");
                }
            }, 140);
        }, 400);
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

    function updateTooltipAbilityButton(entity, ownerKey) {
        const button = elements.tooltipAbilityButton;
        if (!button) return;

        const isBoardRaes = ownerKey?.startsWith("board:") && entity?.pieceId === "raes";
        button.hidden = !isBoardRaes;
        if (!isBoardRaes) return;

        button.dataset.unitId = String(entity.id);
        button.classList.toggle("is-armed", Boolean(entity.hardcoreArmed));

        if (entity.hardcoreArmed) {
            button.textContent = "HARDCORE ARMED · NEXT MOVE";
            button.disabled = true;
            return;
        }

        const canActivate = gameState.phase === "PLAY" &&
            entity.team === gameState.currentTurn &&
            canUseAction("move", entity.team);
        const hasCoins = gameState.coins[entity.team] >= 2;
        button.disabled = !canActivate || !hasCoins;
        button.textContent = !hasCoins
            ? "HARDCORE · NEED 2 COINS"
            : canActivate
                ? "ACTIVATE HARDCORE · 2 COINS"
                : "HARDCORE · YOUR TURN ONLY";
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
        updateTooltipAbilityButton(entity, ownerKey);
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

        // Do not move the tooltip with pointermove. Keeping it anchored at the
        // initial hover position lets the pointer enter and interact with it.

        elements.board.addEventListener("pointerout", event => {
            const fromSquare = event.target.closest(".board-square");
            if (!fromSquare) return;
            const toSquare = event.relatedTarget?.closest?.(".board-square");
            if (toSquare && elements.board.contains(toSquare)) return;
            if (elements.tooltip.contains(event.relatedTarget)) return;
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
            // Summon tooltips are also anchored where they first appeared so
            // they can be entered with the pointer without chasing it.
            list.addEventListener("pointerout", event => {
                const fromButton = event.target.closest(".summon-button");
                if (!fromButton) return;
                const toButton = event.relatedTarget?.closest?.(".summon-button");
                if (toButton && list.contains(toButton)) return;
                if (elements.tooltip.contains(event.relatedTarget)) return;
                if (tooltipOwner?.startsWith("summon:")) hideUnitTooltip();
            });
        }
    }

    elements.tooltip.addEventListener("pointerenter", () => {
        // Cancel either stage of a pending close as soon as the pointer reaches
        // the popup. This applies to every unit tooltip, not only Raes.
        if (tooltipHideTimer) {
            window.clearTimeout(tooltipHideTimer);
            tooltipHideTimer = null;
        }
        if (tooltipOwner && !elements.tooltip.hidden) {
            elements.tooltip.classList.add("is-visible");
        }
    });

    // Close as soon as the pointer leaves the tooltip itself. Do not exempt
    // board squares or summon buttons here: those exemptions caused the popup
    // to remain open after the pointer had already left it.
    elements.tooltip.addEventListener("pointerleave", () => {
        // Leaving the popup itself always closes it. In particular, do not
        // keep it open just because the pointer entered another board square
        // or summon button; those are outside the popup boundary.
        if (tooltipHideTimer) {
            window.clearTimeout(tooltipHideTimer);
            tooltipHideTimer = null;
        }
        tooltipOwner = null;
        elements.tooltip.classList.remove("is-visible");
        elements.tooltip.hidden = true;
    });

    elements.tooltipAbilityButton?.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();

        const unitId = Number(elements.tooltipAbilityButton.dataset.unitId);
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || unit.pieceId !== "raes" || unit.hardcoreArmed) return;

        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            setBoardHint("HARDCORE can only be activated for your Raes during your turn.");
            updateTooltipAbilityButton(unit, `board:${unit.id}`);
            return;
        }
        if (gameState.coins[unit.team] < 2 || !spendCoins(unit.team, 2)) {
            setBoardHint("HARDCORE requires 2 coins.");
            updateTooltipAbilityButton(unit, `board:${unit.id}`);
            return;
        }

        unit.hardcoreArmed = true;
        updateTooltipAbilityButton(unit, `board:${unit.id}`);
        setBoardHint(`${unit.team} Raes activated HARDCORE. Its next move will deal 1 damage to enemy units directly beside the landing square.`);
        window.dispatchEvent(new CustomEvent("nullfield:abilityactivated", {
            detail: { unit: { ...unit }, ability: "HARDCORE", coinCost: 2 }
        }));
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
                            { transform: `translate(${dx}px, ${dy}px) scale(.86)`, opacity: .68 },
                            { transform: "translate(0, 0) scale(1.06)", opacity: 1, offset: .78 },
                            { transform: "translate(0, 0) scale(1)", opacity: 1 }
                        ], {
                            duration: animation.duration || 290,
                            easing: "cubic-bezier(.2,.75,.25,1)"
                        });
                    }
                } else if (animation.type === "hit" && typeof image.animate === "function") {
                    image.animate([
                        { transform: "translateX(0) scale(1)", filter: "brightness(1)" },
                        { transform: "translateX(-4px) rotate(-3deg) scale(.94)", filter: "brightness(1.8)", offset: .35 },
                        { transform: "translateX(3px) rotate(2deg) scale(1.02)", filter: "brightness(1.35)", offset: .62 },
                        { transform: "translateX(0) scale(1)", filter: "brightness(1)" }
                    ], { duration: 290, easing: "ease-out" });
                }
            }

            if (animation?.hitUnitIds?.includes(unit.id) && typeof image.animate === "function") {
                image.animate([
                    { transform: "translateX(0) scale(1)", filter: "brightness(1)" },
                    { transform: "translateX(-4px) rotate(-3deg) scale(.94)", filter: "brightness(1.8)", offset: .35 },
                    { transform: "translateX(3px) rotate(2deg) scale(1.02)", filter: "brightness(1.35)", offset: .62 },
                    { transform: "translateX(0) scale(1)", filter: "brightness(1)" }
                ], { duration: 290, easing: "ease-out" });
            }
        }
        updateBoardHighlights();
    }

    function animateCapturedPiece(square) {
        const original = square?.querySelector(".board-piece-image");
        if (!original) return;
        const rect = original.getBoundingClientRect();
        const ghost = original.cloneNode(true);
        ghost.style.position = "fixed";
        ghost.style.left = `${rect.left}px`;
        ghost.style.top = `${rect.top}px`;
        ghost.style.width = `${rect.width}px`;
        ghost.style.height = `${rect.height}px`;
        ghost.style.margin = "0";
        ghost.style.zIndex = "9999";
        ghost.style.pointerEvents = "none";
        ghost.style.transformOrigin = "center";
        document.body.appendChild(ghost);

        if (typeof ghost.animate === "function") {
            const animation = ghost.animate([
                { opacity: 1, transform: "scale(1) rotate(0deg)", filter: "blur(0px)" },
                { opacity: 0.82, transform: "scale(1.12) rotate(-5deg)", offset: 0.28 },
                { opacity: 0, transform: "scale(.28) rotate(16deg)", filter: "blur(5px)" }
            ], {
                duration: 330,
                easing: "cubic-bezier(.22,.72,.24,1)"
            });
            animation.onfinish = () => ghost.remove();
            animation.oncancel = () => ghost.remove();
        } else {
            ghost.classList.add("piece-capture-fallback");
            window.setTimeout(() => ghost.remove(), 360);
        }
    }

    function getPieceTargets(unit, targetType) {
        const piece = getPieceById(unit.pieceId);
        const method = targetType === "attack" ? piece?.getAttackTargets : piece?.getMoveTargets;
        if (typeof method === "function") {
            return method.call(piece, unit.row, unit.col, getUnitAt)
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
        if (!elements.tooltip.hidden && !elements.tooltip.matches(":hover")) {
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

    function hasAffordablePiece(team) {
        return Object.values(pieceRegistry).some(piece => {
            const cost = Number(piece.cost);
            return Number.isFinite(cost) && cost > 0 && gameState.coins[team] >= cost;
        });
    }

    function canUseAction(action, team = gameState.currentTurn) {
        if (gameState.phase === "GAME_OVER" || team !== gameState.currentTurn) return false;
        if (action !== "summon" && action !== "move") return false;
        if (gameState.phase === "SETUP") return action === "summon" && hasAffordablePiece(team);
        return gameState.phase === "PLAY" && gameState.actions.totalCount < MAX_ACTIONS_PER_TURN;
    }

    function useAction(action, team = gameState.currentTurn) {
        // During initial deployment, affordability was checked before payment.
        // Do not re-check it after coins have been deducted: the final summon
        // is allowed to leave the player with zero coins.
        if (gameState.phase === "SETUP") {
            return action === "summon" && team === gameState.currentTurn && !gameState.gameOver;
        }
        if (!canUseAction(action, team)) return false;
        if (action === "summon") gameState.actions.summonCount += 1;
        else if (action === "move") gameState.actions.moveCount += 1;
        else return false;
        gameState.actions.totalCount += 1;
        updateTurnUI();
        return true;
    }

    function updateTurnUI() {
        if (gameState.phase === "GAME_OVER" && gameState.gameOver) {
            elements.currentTurn.textContent = gameState.gameOver.winner
                ? `${gameState.gameOver.winner} WINS`
                : "DRAW";
            elements.turnActions.textContent = "GAME OVER";
        } else if (gameState.phase === "SETUP") {
            elements.currentTurn.textContent = `${gameState.currentTurn} DEPLOYMENT`;
            elements.turnActions.textContent = "INITIAL SETUP · SPEND YOUR COINS";
        } else {
            elements.currentTurn.textContent = `${gameState.currentTurn} TURN`;
            elements.turnActions.textContent = `ACTIONS ${gameState.actions.totalCount}/${MAX_ACTIONS_PER_TURN} · SUMMON ${gameState.actions.summonCount} · MOVE ${gameState.actions.moveCount}`;
        }
        elements.turnIndicator.classList.toggle("black-turn", gameState.currentTurn === "BLACK");
        elements.turnIndicator.classList.toggle("game-over", gameState.phase === "GAME_OVER");
        renderSummonLists();
    }

    function advanceDeploymentIfExhausted() {
        if (gameState.phase !== "SETUP" || hasAffordablePiece(gameState.currentTurn)) return false;
        const completedTeam = gameState.currentTurn;
        gameState.pendingSummon = null;
        gameState.selectedUnitId = null;
        hideUnitTooltip();
        elements.board.querySelectorAll(".selected-unit").forEach(square => square.classList.remove("selected-unit"));

        if (completedTeam === "WHITE") {
            gameState.currentTurn = "BLACK";
            setBoardHint("WHITE deployment complete. BLACK: spend your starting coins to place units.");
        } else {
            gameState.phase = "PLAY";
            gameState.currentTurn = "WHITE";
            gameState.actions.summonCount = 0;
            gameState.actions.moveCount = 0;
            gameState.actions.totalCount = 0;
            setBoardHint("Initial deployment complete. WHITE's first turn begins. Each turn has 2 actions, and the active team gains 1 coin when its turn ends.");
        }

        updateBoardHighlights();
        updateTurnUI();
        window.dispatchEvent(new CustomEvent("nullfield:deploymentchange", {
            detail: { completedTeam, phase: gameState.phase, currentTurn: gameState.currentTurn }
        }));
        if (gameState.phase === "SETUP" && !hasAffordablePiece(gameState.currentTurn)) {
            return advanceDeploymentIfExhausted();
        }
        if (gameState.phase === "PLAY") checkGameOver();
        return true;
    }

    function checkGameOver() {
        if (gameState.phase !== "PLAY") return false;
        const whiteCount = gameState.units.filter(unit => unit.team === "WHITE").length;
        const blackCount = gameState.units.filter(unit => unit.team === "BLACK").length;
        if (whiteCount > 0 && blackCount > 0) return false;

        const winner = whiteCount === 0 && blackCount === 0
            ? null
            : whiteCount === 0 ? "BLACK" : "WHITE";
        const loser = winner ? enemyOf(winner) : null;
        gameState.phase = "GAME_OVER";
        gameState.gameOver = { winner, loser, reason: "all-units-captured" };
        gameState.pendingSummon = null;
        gameState.selectedUnitId = null;
        hideUnitTooltip();
        updateBoardHighlights();
        updateTurnUI();

        const message = winner
            ? `GAME OVER — ${winner} wins. All ${loser} units have been captured.`
            : "GAME OVER — Draw. Both teams have no units remaining.";
        setBoardHint(message);
        window.dispatchEvent(new CustomEvent("nullfield:gameover", { detail: { ...gameState.gameOver } }));
        return true;
    }

    function endTurn() {
        if (gameState.phase !== "PLAY" || gameState.gameOver) return false;
        const completedTeam = gameState.currentTurn;
        // Turn income is granted to the team whose turn has just finished.
        gameState.coins[completedTeam] += 1;
        updateCoins();
        animateCoinChange(completedTeam);

        gameState.currentTurn = enemyOf(completedTeam);
        gameState.actions.summonCount = 0;
        gameState.actions.moveCount = 0;
        gameState.actions.totalCount = 0;
        gameState.pendingSummon = null;
        gameState.selectedUnitId = null;
        hideUnitTooltip();
        elements.board.querySelectorAll(".selected-unit").forEach(square => square.classList.remove("selected-unit"));
        updateBoardHighlights();
        updateTurnUI();
        setBoardHint(`${gameState.currentTurn} turn. Summon or move/attack. ${completedTeam} received +1 coin for completing its turn.`);
        window.dispatchEvent(new CustomEvent("nullfield:turnchange", { detail: { currentTurn: gameState.currentTurn, incomeTeam: completedTeam, income: 1 } }));
        return true;
    }

    function finishTurnIfReady() {
        if (gameState.phase === "PLAY" && gameState.actions.totalCount >= MAX_ACTIONS_PER_TURN) {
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
            action.textContent = active ? "SELECTED" : gameState.phase === "SETUP" ? "DEPLOY" : "SUMMON";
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
            setBoardHint(gameState.phase === "SETUP"
                ? `${team} has no affordable unit left to deploy.`
                : `You have used all ${MAX_ACTIONS_PER_TURN} actions this turn.`);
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
        const isInitialDeployment = gameState.phase === "SETUP";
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
        setBoardHint(isInitialDeployment
            ? `${unit.team} ${unit.name} deployed at ${unit.coordinate}. Keep placing units while you have enough coins.`
            : `${unit.team} ${unit.name} summoned at ${unit.coordinate}. Actions ${gameState.actions.totalCount}/${MAX_ACTIONS_PER_TURN}.`);
        window.dispatchEvent(new CustomEvent("nullfield:unitsummoned", { detail: { ...unit } }));
        if (isInitialDeployment) advanceDeploymentIfExhausted();
        else finishTurnIfReady();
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

    function resolveHardcoreOnLanding(unit) {
        if (!unit?.hardcoreArmed) return null;

        // HARDCORE is a one-use charge: the next successful landing consumes it.
        unit.hardcoreArmed = false;
        const sideSquares = [
            { row: unit.row, col: unit.col - 1 },
            { row: unit.row, col: unit.col + 1 }
        ];
        const hitUnitIds = [];
        const affected = [];
        let coinReward = 0;

        for (const position of sideSquares) {
            if (!inBounds(position.row, position.col)) continue;
            const target = getUnitAt(position.row, position.col);
            if (!target || target.team === unit.team) continue;

            const targetSquare = elements.board.querySelector(
                `.board-square[data-row="${target.row}"][data-col="${target.col}"]`
            );
            const before = { ...target };
            target.health -= 1;
            const destroyed = target.health <= 0;

            if (destroyed) {
                animateCapturedPiece(targetSquare);
                gameState.units = gameState.units.filter(candidate => candidate.id !== target.id);
                coinReward += 1;
            } else {
                hitUnitIds.push(target.id);
            }

            affected.push({
                target: before,
                healthAfter: destroyed ? 0 : target.health,
                destroyed
            });
        }

        if (coinReward > 0) addCoins(unit.team, coinReward);

        const names = affected.map(item => `${item.target.name} (${item.target.coordinate})`);
        const message = affected.length
            ? `HARDCORE hit ${names.join(" and ")} for 1 damage${coinReward ? `; +${coinReward} coin${coinReward === 1 ? "" : "s"} for capture${coinReward === 1 ? "" : "s"}` : ""}.`
            : "HARDCORE triggered, but there were no enemy units directly beside the landing square.";

        window.dispatchEvent(new CustomEvent("nullfield:hardcore", {
            detail: {
                unit: { ...unit },
                affected,
                coinReward,
                landing: { row: unit.row, col: unit.col, coordinate: unit.coordinate }
            }
        }));

        return { hitUnitIds, affected, coinReward, message };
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
            const hardcoreResult = resolveHardcoreOnLanding(unit);
            renderUnits({
                type: "move",
                unitId: unit.id,
                fromRow,
                fromCol,
                fromRect,
                hitUnitIds: hardcoreResult?.hitUnitIds || []
            });
            hideUnitTooltip();
            setBoardHint(`${unit.team} ${unit.name} moved from ${from} to ${unit.coordinate}.${hardcoreResult ? ` ${hardcoreResult.message}` : ""}`);
            window.dispatchEvent(new CustomEvent("nullfield:unitmoved", {
                detail: { unit: { ...unit }, from, to: unit.coordinate, hardcore: hardcoreResult }
            }));
            if (!checkGameOver()) finishTurnIfReady();
            return true;
        }

        if (target && target.team !== unit.team && containsPosition(legal.attacks, row, col)) {
            if (!useAction("move", unit.team)) return false;
            const damage = Math.max(0, Number(unit.attack) || 0);
            const attackerFrom = unit.coordinate;
            const attackerFromRow = unit.row;
            const attackerFromCol = unit.col;
            const attackerSquare = elements.board.querySelector(
                `.board-square[data-row="${attackerFromRow}"][data-col="${attackerFromCol}"]`
            );
            const attackerFromRect = attackerSquare?.getBoundingClientRect();
            const targetSquare = elements.board.querySelector(
                `.board-square[data-row="${row}"][data-col="${col}"]`
            );
            const targetSnapshotBefore = { ...target };

            target.health -= damage;
            const wasDestroyed = target.health <= 0;
            const targetSnapshot = { ...target };

            if (wasDestroyed) {
                // Show the defeated unit fading out while the attacker advances
                // into the captured square.
                animateCapturedPiece(targetSquare);
                gameState.units = gameState.units.filter(candidate => candidate.id !== target.id);
                unit.row = row;
                unit.col = col;
                unit.coordinate = getCoordinate(row, col);
                gameState.selectedUnitId = unit.id;
                addCoins(unit.team, 1);
                const hardcoreResult = resolveHardcoreOnLanding(unit);
                renderUnits({
                    type: "move",
                    unitId: unit.id,
                    fromRow: attackerFromRow,
                    fromCol: attackerFromCol,
                    fromRect: attackerFromRect,
                    duration: 330,
                    hitUnitIds: hardcoreResult?.hitUnitIds || []
                });
                hideUnitTooltip();
                targetSnapshot.hardcore = hardcoreResult;
            } else {
                renderUnits({ type: "hit", unitId: target.id });
            }

            const hardcoreMessage = wasDestroyed && targetSnapshot.hardcore
                ? ` ${targetSnapshot.hardcore.message}`
                : "";
            setBoardHint(`${unit.team} ${unit.name} attacked ${target.team} ${target.name} at ${target.coordinate} for ${damage} damage${wasDestroyed ? ` — unit captured, attacker advanced to ${unit.coordinate}, +1 coin` : ` — ${target.health} HP left`}.${hardcoreMessage}`);
            window.dispatchEvent(new CustomEvent("nullfield:unitattacked", {
                detail: {
                    attacker: { ...unit },
                    target: wasDestroyed ? targetSnapshot : { ...targetSnapshotBefore, health: target.health },
                    damage,
                    destroyed: wasDestroyed,
                    coinReward: wasDestroyed ? 1 : 0,
                    attackerFrom,
                    attackerTo: wasDestroyed ? unit.coordinate : attackerFrom,
                    hardcore: wasDestroyed ? targetSnapshot.hardcore || null : null
                }
            }));

            if (!checkGameOver()) finishTurnIfReady();
            return true;
        }
        return false;
    }

    elements.board.addEventListener("click", event => {
        if (suppressNextClick || gameState.phase === "GAME_OVER") return;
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
        gameState.phase = "SETUP";
        gameState.gameOver = null;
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
        setBoardHint(`WHITE initial deployment. Place as many units as your starting coins can afford. BLACK deploys after WHITE has no affordable units.`);
        window.dispatchEvent(new CustomEvent("nullfield:reset"));
    }

    elements.restartButton.addEventListener("click", resetGame);

    window.NULLFIELD = {
        getState() {
            return {
                currentTurn: gameState.currentTurn,
                phase: gameState.phase,
                gameOver: gameState.gameOver ? { ...gameState.gameOver } : null,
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
        setBoardHint(`WHITE initial deployment: place as many units as your coins can afford in the bottom 7 rows. BLACK deploys in the top 7 rows after WHITE is done.`);
        advanceDeploymentIfExhausted();
        console.log("NULLFIELD initialized.");
    }

    initializeGame();
})();
