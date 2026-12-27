/* =========================================
   NULLFIELD - Main Game System
   Movement, attacks, summons, fixed unit information panel and board navigation
   ========================================= */
(() => {
    "use strict";

    const BOARD_SIZE = 20;
    const OPENING_BARRIER_SPLIT_ROW = Math.floor(BOARD_SIZE / 2);
    const INITIAL_COINS = 7;
    const DEPLOYMENT_DEPTH = 7;
    const MAX_ACTIONS_PER_TURN = 2;
    const ZOOM_MIN = 0.4;
    const FIPLER_DIAGONALS = [
        [-1, -1], [-1, 1], [1, -1], [1, 1]
    ];
    const BLACKOUT_ADJACENT_DIRECTIONS = [
        [-1, -1], [-1, 0], [-1, 1],
        [0, -1],            [0, 1],
        [1, -1],  [1, 0],   [1, 1]
    ];
    const ZOOM_MAX = 4;

    const gameState = {
        currentTurn: "WHITE",
        phase: "PLAY", // Both teams use the same two-action turn from the opening move.
        openingBarrierActive: true,
        openingRoundComplete: false,
        gameOver: null,
        cheatEnabled: false,
        coins: { WHITE: INITIAL_COINS, BLACK: INITIAL_COINS },
        actions: { summonCount: 0, moveCount: 0, passCount: 0, totalCount: 0 },
        units: [],
        nextUnitId: 1,
        pendingSummon: null,
        pendingLagaxyTeleportUnitId: { WHITE: null, BLACK: null },
        pendingFiplerShotUnitId: { WHITE: null, BLACK: null },
        pendingProjectQQuUnitId: { WHITE: null, BLACK: null },
        pendingProjectQXuUnitId: { WHITE: null, BLACK: null },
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
        whiteSpecialPieceList: document.getElementById("white-special-piece-list"),
        blackSpecialPieceList: document.getElementById("black-special-piece-list"),
        restartButton: document.getElementById("restart-button"),
        boardThemeToggleButton: document.getElementById("board-theme-toggle-button"),
        cheatToggleButton: document.getElementById("cheat-toggle-button"),
        cheatRemoveBarriersButton: document.getElementById("cheat-remove-barriers-button"),
        cheatControls: document.getElementById("cheat-controls"),
        cheatTurnSelect: document.getElementById("cheat-turn-select"),
        cheatFinishSetup: document.getElementById("cheat-finish-setup"),
        infoPanel: document.getElementById("unit-info-panel"),
        infoImage: document.getElementById("info-image"),
        infoName: document.getElementById("info-name"),
        infoTeam: document.getElementById("info-team"),
        infoCoordinate: document.getElementById("info-coordinate"),
        infoHealth: document.getElementById("info-health"),
        infoAttack: document.getElementById("info-attack"),
        infoMovement: document.getElementById("info-movement"),
        infoRange: document.getElementById("info-range"),
        infoCost: document.getElementById("info-cost"),
        infoDescription: document.getElementById("info-description"),
        infoAbilityButton: document.getElementById("info-ability-button"),
        projectQAbilityButtons: document.getElementById("project-q-ability-buttons"),
        infoProjectQQuButton: document.getElementById("info-projectq-qu-button"),
        infoProjectQXuButton: document.getElementById("info-projectq-xu-button"),
        tacticalPopup: document.getElementById("tactical-popup"),
        tacticalPopupTitle: document.getElementById("tactical-popup-title"),
        tacticalPopupDescription: document.getElementById("tactical-popup-description"),
        tacticalPopupStatus: document.getElementById("tactical-popup-status"),
        tacticalPopupButton: document.getElementById("tactical-popup-button"),
        tacticalPopupSecondaryButton: document.getElementById("tactical-popup-secondary-button"),
        tacticalPopupClose: document.getElementById("tactical-popup-close")
    };

    const pieceRegistry = window.NULLFIELD_PIECES || {};
    const registeredPieces = Object.values(pieceRegistry);
    const pieceById = new Map(registeredPieces.map(piece => [piece.id, piece]));
    const isComputerTurn = team => Boolean(window.NULLFIELD_AI?.isAITurn?.(team));
    const boardSquares = [];
    const boardSquareByPosition = new Map();
    // Reuse piece image nodes between renders instead of rebuilding the whole board.
    const unitImageById = new Map();
    const unitSquareById = new Map();
    let unitPositionIndex = null;

    const squareIndex = (row, col) => row * BOARD_SIZE + col;
    const getBoardSquare = (row, col) => {
        if (!Number.isInteger(row) || !Number.isInteger(col) ||
            row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return null;
        return boardSquareByPosition.get(squareIndex(row, col)) || null;
    };
    const invalidateUnitPositionIndex = () => { unitPositionIndex = null; };

    function setBoardTheme(theme) {
        const isWhite = theme === "white";
        document.body.dataset.boardTheme = isWhite ? "white" : "dark";
        if (elements.boardThemeToggleButton) {
            const nextMode = isWhite ? "dark" : "white";
            elements.boardThemeToggleButton.textContent = `${nextMode.toUpperCase()} MODE`;
            elements.boardThemeToggleButton.title = `Switch to ${nextMode} board mode`;
            elements.boardThemeToggleButton.setAttribute("aria-label", `Switch to ${nextMode} board mode`);
            elements.boardThemeToggleButton.setAttribute("aria-pressed", String(isWhite));
        }
    }

    elements.boardThemeToggleButton?.addEventListener("click", () => {
        const nextTheme = document.body.dataset.boardTheme === "white" ? "dark" : "white";
        setBoardTheme(nextTheme);
    });
    setBoardTheme("dark");

    let dragState = null;
    let suppressNextClick = false;
    let infoUnitId = null;
    let tacticalPopupUnitId = null;
    let summonListRenderKey = null;

    // ---------- Basic helpers ----------
    const isValidTeam = team => team === "WHITE" || team === "BLACK";
    const isBlackoutActive = () => Boolean(window.NULLFIELD_BLACKOUT?.isActive?.());
    const isUnitInNullZone = unit => Boolean(
        unit && window.NULLFIELD_NULL_ZONE?.contains?.(Number(unit.row), Number(unit.col))
    );
    const doesFogAttackHit = (attacker, target, damage = 0, attackName = "ATTACK") => {
        const fog = window.NULLFIELD_FOG;
        if (!fog?.isActive?.()) return true;
        return fog.rollAttack(attacker, target, damage, attackName) !== false;
    };
    const enemyOf = team => team === "WHITE" ? "BLACK" : "WHITE";

    function syncBlackoutUnitStats(unit, active) {
        if (!unit) return;
        const originalKeys = {
            attack: "__nfBlackoutOriginalAttack",
            movement: "__nfBlackoutOriginalMovement",
            range: "__nfBlackoutOriginalRange"
        };
        if (active) {
            Object.entries(originalKeys).forEach(([stat, key]) => {
                if (Object.prototype.hasOwnProperty.call(unit, key)) return;
                Object.defineProperty(unit, key, {
                    configurable: true,
                    enumerable: false,
                    writable: true,
                    value: Number(unit[stat]) || 0
                });
            });
            unit.attack = 1;
            unit.movement = 1;
            unit.range = 1;
        } else {
            Object.entries(originalKeys).forEach(([stat, key]) => {
                if (!Object.prototype.hasOwnProperty.call(unit, key)) return;
                unit[stat] = unit[key];
                delete unit[key];
            });
        }
    }
    const getPieceById = pieceId => pieceById.get(pieceId) || null;
    const getUnitAt = (row, col) => {
        if (!inBounds(row, col)) return null;
        if (!unitPositionIndex) {
            unitPositionIndex = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
            for (const unit of gameState.units) {
                if (inBounds(unit.row, unit.col)) unitPositionIndex[unit.row][unit.col] = unit;
            }
        }
        return unitPositionIndex[row][col];
    };
    const getSelectedUnit = () => gameState.units.find(unit => unit.id === gameState.selectedUnitId) || null;
    const getCoordinate = (row, col) => `${String.fromCharCode(65 + col)}${BOARD_SIZE - row}`;
    const inBounds = (row, col) => row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;

    // C. Miner is a stationary economy unit. A team must already own at least
    // one unit with movement capability before it can be summoned.
    function hasMovableAlly(team) {
        return isValidTeam(team) && gameState.units.some(unit =>
            unit.team === team && unit.pieceId !== "cminer" && Number(unit.movement) > 0
        );
    }

    function canSummonCMiner(team) {
        // The movement prerequisite is a game rule, so it also applies in CHEAT mode.
        return hasMovableAlly(team);
    }

    // The opening seal blocks the center boundary until BLACK's first fourth-turn
    // draft refresh. After that, Map-Barrier.js checks the randomly placed edge walls.
    function getBarrierOnPath(origin, target) {
        if (!origin || !target) return null;
        if (gameState.openingBarrierActive &&
            (origin.row < OPENING_BARRIER_SPLIT_ROW) !== (target.row < OPENING_BARRIER_SPLIT_ROW)) {
            return { type: "opening" };
        }
        return window.NULLFIELD_MAP_BARRIER?.getBlockingEdge?.(origin, target) || null;
    }

    function isSameOpeningBarrierSide(origin, target) {
        return !getBarrierOnPath(origin, target);
    }

    function isBlockedByOpeningBarrier(origin, target) {
        return Boolean(getBarrierOnPath(origin, target));
    }

    function animateBarrierPathImpact(origin, target) {
        const blocker = getBarrierOnPath(origin, target);
        if (!blocker) return false;
        if (blocker.type === "opening") animateOpeningBarrierImpact();
        else window.NULLFIELD_MAP_BARRIER?.animateImpact?.(blocker);
        return true;
    }

    function describeBarrierBlock(blocker, action = "movement or attack") {
        return blocker?.type === "opening"
            ? `The opening seal blocks ${action} across the center. It will collapse after BLACK's fourth turn.`
            : `A MAP BARRIER blocks this ${action}. Each barrier relocates on its own randomized 1-4 completed-turn timer.`;
    }
    const PENDING_TACTICAL_KEYS = [
        "pendingLagaxyTeleportUnitId",
        "pendingFiplerShotUnitId",
        "pendingProjectQQuUnitId",
        "pendingProjectQXuUnitId"
    ];

    function getPendingUnitId(stateKey, team) {
        if (!isValidTeam(team)) return null;
        const pendingByTeam = gameState[stateKey];
        return pendingByTeam && typeof pendingByTeam === "object"
            ? pendingByTeam[team] ?? null
            : null;
    }

    function setPendingUnitId(stateKey, team, unitId) {
        if (!isValidTeam(team)) return false;
        if (!gameState[stateKey] || typeof gameState[stateKey] !== "object") {
            gameState[stateKey] = { WHITE: null, BLACK: null };
        }
        gameState[stateKey][team] = unitId;
        return true;
    }

    function clearPendingUnitId(stateKey, team, expectedUnitId = null) {
        if (!isValidTeam(team)) return false;
        const pendingByTeam = gameState[stateKey];
        if (!pendingByTeam || typeof pendingByTeam !== "object") return false;
        if (expectedUnitId !== null && pendingByTeam[team] !== expectedUnitId) return false;
        pendingByTeam[team] = null;
        return true;
    }

    function clearAllPendingTacticalActions() {
        for (const stateKey of PENDING_TACTICAL_KEYS) {
            gameState[stateKey] = { WHITE: null, BLACK: null };
        }
    }

    function clearPendingActionsForUnit(unitId) {
        for (const stateKey of PENDING_TACTICAL_KEYS) {
            for (const team of ["WHITE", "BLACK"]) {
                clearPendingUnitId(stateKey, team, unitId);
            }
        }
    }

    function prunePendingTacticalActions() {
        for (const stateKey of PENDING_TACTICAL_KEYS) {
            for (const team of ["WHITE", "BLACK"]) {
                const pendingId = getPendingUnitId(stateKey, team);
                if (pendingId !== null && !gameState.units.some(unit => unit.id === pendingId && unit.team === team)) {
                    clearPendingUnitId(stateKey, team, pendingId);
                }
            }
        }
    }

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

    function isDeploymentSquare(team, row, col) {
        // CHEAT allows a summon on every in-bounds square at every stage of the game.
        // Keep the normal first-seven-rows deployment rule when CHEAT is disabled.
        if (!inBounds(row, col)) return false;
        if (gameState.cheatEnabled) return true;
        if (team === "WHITE") return row >= BOARD_SIZE - DEPLOYMENT_DEPTH;
        if (team === "BLACK") return row < DEPLOYMENT_DEPTH;
        return false;
    }

    function canPlaceSummonAt(team, row, col) {
        // This is the single placement rule used by both visual highlights and
        // the actual placement handler, so what is highlighted is always legal.
        return isValidTeam(team) &&
            isDeploymentSquare(team, row, col) &&
            !getUnitAt(row, col);
    }

    // ---------- Fixed unit information panel ----------
    function clearUnitInfo() {
        infoUnitId = null;
        elements.infoPanel.dataset.empty = "true";
        elements.infoImage.removeAttribute("src");
        elements.infoImage.alt = "";
        elements.infoName.textContent = "";
        elements.infoTeam.textContent = "";
        elements.infoCoordinate.textContent = "";
        elements.infoHealth.textContent = "";
        elements.infoAttack.textContent = "";
        elements.infoMovement.textContent = "";
        elements.infoRange.textContent = "";
        elements.infoCost.textContent = "";
        elements.infoDescription.textContent = "";
        elements.infoAbilityButton.hidden = true;
        elements.infoAbilityButton.closest(".unit-info-actions").hidden = true;
        elements.infoAbilityButton.disabled = true;
        elements.infoAbilityButton.classList.remove("is-armed");
        elements.infoAbilityButton.dataset.unitId = "";
        elements.projectQAbilityButtons.hidden = true;
        for (const button of [elements.infoProjectQQuButton, elements.infoProjectQXuButton]) {
            button.disabled = true;
            button.classList.remove("is-armed");
            button.dataset.unitId = "";
        }
    }

    function getHardcoreButtonState(entity) {
        if (entity.isPreview) {
            return { text: "AVAILABLE AFTER SUMMON", disabled: true, armed: false, status: "Deploy Raes before activating HARDCORE." };
        }
        if (entity.hardcoreArmed) {
            return { text: "HARDCORE ARMED · NEXT MOVE", disabled: true, armed: true, status: "HARDCORE remains armed across turns. Its next successful landing deals 1 damage to adjacent enemies." };
        }

        const canActivate = gameState.phase === "PLAY" &&
            entity.team === gameState.currentTurn &&
            canUseAction("move", entity.team);
        const hasCoins = gameState.cheatEnabled || gameState.coins[entity.team] >= 3;
        const text = !hasCoins
            ? "NEED 3 COINS"
            : canActivate
                ? gameState.cheatEnabled ? "ACTIVATE HARDCORE · FREE" : "ACTIVATE HARDCORE · 3 COINS"
                : "YOUR TURN ONLY";
        const status = !hasCoins
            ? "You need 3 coins to activate this ability."
            : canActivate
                ? `${gameState.cheatEnabled ? "CHEAT MODE: no coins will be spent. " : "Costs 3 coins. "}Consumes one turn action. The charge remains armed until its next successful landing.`
                : `Available during ${entity.team}'s turn when a move action is available.`;
        return { text, disabled: !canActivate || !hasCoins, armed: false, status };
    }

    function getKillustButtonState(entity) {
        if (entity.isPreview) {
            return { text: "AVAILABLE AFTER SUMMON", disabled: true, armed: false, status: "Deploy Kilikal before activating KILLUST." };
        }
        if (entity.killustActive) {
            return { text: "KILLUST ACTIVE · NEXT MOVE / ATTACK", disabled: true, armed: true, status: "KILLUST is active. Its next successful move or attack consumes the effect; it persists across turns until then." };
        }
        if (entity.killustUsedThisTurn) {
            return { text: "KILLUST USED · THIS TURN", disabled: true, armed: false, status: "KILLUST can only be activated once per turn." };
        }

        const canActivate = gameState.phase === "PLAY" &&
            entity.team === gameState.currentTurn &&
            canUseAction("move", entity.team);
        const hasCoins = gameState.cheatEnabled || gameState.coins[entity.team] >= 3;
        const text = !hasCoins
            ? "NEED 3 COINS"
            : canActivate
                ? gameState.cheatEnabled ? "ACTIVATE KILLUST · FREE" : "ACTIVATE KILLUST · 3 COINS"
                : "YOUR TURN ONLY";
        const status = !hasCoins
            ? "You need 3 coins to activate KILLUST."
            : canActivate
                ? `${gameState.cheatEnabled ? "CHEAT MODE: no coins will be spent. " : "Costs 3 coins. "}Consumes one turn action. The effect remains armed across turns until Kilikal's next successful move or attack.`
                : `Available during ${entity.team}'s turn when a move action is available.`;
        return { text, disabled: !canActivate || !hasCoins, armed: false, status };
    }

    function getSolvernButtonState(entity) {
        if (entity.isPreview) {
            return { text: "AVAILABLE AFTER SUMMON", disabled: true, armed: false, status: "Deploy Lumin before activating SOLVERN." };
        }

        const canActivate = gameState.phase === "PLAY" &&
            entity.team === gameState.currentTurn &&
            canUseAction("move", entity.team);
        // CHEAT mode bypasses coin costs for summons and tactical abilities.
        // Keep the button state consistent with spendCoins(), which already
        // treats CHEAT mode as having an unlimited coin supply.
        const hasCoins = gameState.cheatEnabled || gameState.coins[entity.team] >= 8;
        const text = !hasCoins
            ? "NEED 8 COINS"
            : canActivate
                ? gameState.cheatEnabled
                    ? "ACTIVATE SOLVERN · FREE"
                    : "ACTIVATE SOLVERN · 8 COINS"
                : "YOUR TURN ONLY";
        const status = !hasCoins
            ? "You need 8 coins to activate SOLVERN."
            : canActivate
                ? `${gameState.cheatEnabled ? "CHEAT MODE: no coins will be spent. " : "Costs 8 coins. "}Deals 2 damage to enemy units on Lumin's horizontal row. Consumes one turn action.`
                : `Available during ${entity.team}'s turn when a move action is available.`;
        return { text, disabled: !canActivate || !hasCoins, armed: false, status };
    }

    function getLagaxyTeleportTargets(unit) {
        if (!unit || unit.pieceId !== "lagaxy") return [];
        const piece = getPieceById("lagaxy");
        if (typeof piece?.getAttackTargets !== "function") return [];
        return piece.getAttackTargets(unit.row, unit.col, getUnitAt, unit)
            .filter(pos => inBounds(pos.row, pos.col) && isSameOpeningBarrierSide(unit, pos) && !getUnitAt(pos.row, pos.col));
    }

    // QU uses a circular five-square radius measured between tile centers.
    // It can remove enemy units only; friendly units are never valid targets.
    function getProjectQQuTargets(unit) {
        if (!unit || unit.pieceId !== "projectq") return [];
        const radiusSquared = 5 * 5;
        return gameState.units
            .filter(candidate => candidate.team === enemyOf(unit.team))
            .filter(candidate => isSameOpeningBarrierSide(unit, candidate))
            .filter(candidate => {
                const rowDistance = candidate.row - unit.row;
                const colDistance = candidate.col - unit.col;
                return rowDistance * rowDistance + colDistance * colDistance <= radiusSquared;
            })
            .map(candidate => ({ row: candidate.row, col: candidate.col }));
    }

    // XU can land on any empty square along the board's outer perimeter:
    // all 76 perimeter squares are valid, regardless of barriers between the
    // origin and destination. Occupied perimeter squares remain unavailable.
    function getProjectQXuTargets(unit) {
        if (!unit || unit.pieceId !== "projectq") return [];
        const last = BOARD_SIZE - 1;
        const edgeSquares = [];
        for (let row = 0; row < BOARD_SIZE; row += 1) {
            for (let col = 0; col < BOARD_SIZE; col += 1) {
                const isOuterEdge = row === 0 || row === last || col === 0 || col === last;
                if (!isOuterEdge) continue;
                // Teleportation ignores the opening seal and map barriers.
                // The empty-square check excludes the unit's current tile too.
                if (!getUnitAt(row, col)) edgeSquares.push({ row, col });
            }
        }
        return edgeSquares;
    }

    // ENFUSE affects enemy units only inside a circular three-square radius.
    // Friendly units and ChromeMAC itself are never valid targets.
    function getChromeMACEnfuseTargets(unit) {
        if (!unit || unit.pieceId !== "chromemac") return [];
        const radiusSquared = 3 * 3;
        return gameState.units.filter(candidate => {
            if (candidate.team !== enemyOf(unit.team) || !isSameOpeningBarrierSide(unit, candidate)) return false;
            const rowDistance = candidate.row - unit.row;
            const colDistance = candidate.col - unit.col;
            return rowDistance * rowDistance + colDistance * colDistance <= radiusSquared;
        });
    }

    function getChromeMACButtonState(entity) {
        if (entity.isPreview) {
            return { text: "ENFUSE · AFTER SUMMON", disabled: true, armed: false, status: "Deploy ChromeMAC before activating ENFUSE." };
        }
        const canActivate = gameState.phase === "PLAY" &&
            entity.team === gameState.currentTurn &&
            canUseAction("move", entity.team);
        const hasTargets = getChromeMACEnfuseTargets(entity).length > 0;
        const hasCoins = gameState.cheatEnabled || gameState.coins[entity.team] >= 8;
        const text = !hasTargets
            ? "ENFUSE · NO TARGETS"
            : !hasCoins
                ? "ENFUSE · NEED 8 COINS"
                : canActivate
                    ? gameState.cheatEnabled ? "ACTIVATE ENFUSE · FREE" : "ACTIVATE ENFUSE · 8 COINS"
                    : "ENFUSE · YOUR TURN ONLY";
        const status = !hasTargets
            ? "There are no enemy units within ChromeMAC's three-square radius."
            : !hasCoins
                ? "You need 8 coins to activate ENFUSE."
                : canActivate
                    ? `${gameState.cheatEnabled ? "CHEAT MODE: no coins will be spent. " : "Costs 8 coins. "}Deals 4 damage to enemy units only within a three-square radius. Allied units are unaffected. Consumes one turn action.`
                    : `Available during ${entity.team}'s turn when a move action is available.`;
        return { text, disabled: !canActivate || !hasTargets || !hasCoins, armed: false, status };
    }

    function getFiplerShotRay(unit, dr, dc) {
        if (!unit || !FIPLER_DIAGONALS.some(([r, c]) => r === dr && c === dc)) return [];
        const ray = [];
        for (let distance = 1; distance < BOARD_SIZE; distance += 1) {
            const row = unit.row + dr * distance;
            const col = unit.col + dc * distance;
            if (!inBounds(row, col) || !isSameOpeningBarrierSide(unit, { row, col })) break;
            ray.push({ row, col });

            // HYPER SHOT still pierces ordinary units, but a Barrier is designed
            // to stop the projectile. The Barrier tile itself remains hittable.
            if (getUnitAt(row, col)?.pieceId === "barrier") break;
        }
        return ray;
    }

    function getFiplerShotTargets(unit, dr, dc) {
        return getFiplerShotRay(unit, dr, dc)
            .map(pos => getUnitAt(pos.row, pos.col))
            .filter(target => target && target.team === enemyOf(unit.team));
    }

    function getFiplerAvailableDirections(unit) {
        if (!unit || unit.pieceId !== "fipler") return [];
        return FIPLER_DIAGONALS.filter(([dr, dc]) =>
            getFiplerShotTargets(unit, dr, dc).length > 0
        );
    }

    function getFiplerShotHighlightPositions(unit) {
        const positions = new Map();
        for (const [dr, dc] of getFiplerAvailableDirections(unit)) {
            for (const pos of getFiplerShotRay(unit, dr, dc)) {
                positions.set(`${pos.row},${pos.col}`, pos);
            }
        }
        return [...positions.values()];
    }

    function getFiplerButtonState(entity) {
        if (entity.isPreview) {
            return { text: "AVAILABLE AFTER SUMMON", disabled: true, armed: false, status: "Deploy Fipler before activating HYPER SHOT." };
        }
        if (getPendingUnitId("pendingFiplerShotUnitId", entity.team) === entity.id) {
            return { text: "CANCEL HYPER SHOT", disabled: false, armed: true, status: "Choose a highlighted diagonal target. The 7-coin cost and activation action were already spent; canceling does not refund them." };
        }

        const canActivate = gameState.phase === "PLAY" &&
            entity.team === gameState.currentTurn &&
            canUseAction("move", entity.team);
        const hasTargets = getFiplerAvailableDirections(entity).length > 0;
        const hasCoins = gameState.cheatEnabled || gameState.coins[entity.team] >= 7;
        const text = !hasTargets
            ? "NO DIAGONAL TARGETS"
            : !hasCoins
                ? "NEED 7 COINS"
                : canActivate
                    ? gameState.cheatEnabled ? "SELECT HYPER SHOT · FREE" : "SELECT HYPER SHOT · 7 COINS"
                    : "YOUR TURN ONLY";
        const status = !hasTargets
            ? "There are no enemy units on any diagonal ray."
            : !hasCoins
                ? "You need 7 coins to activate HYPER SHOT."
                : canActivate
                    ? `${gameState.cheatEnabled ? "CHEAT MODE: no coins will be spent. " : "Costs 7 coins. "}Choose a diagonal direction to deal 4 damage to every enemy unit along that ray. Activation consumes one turn action; the armed shot remains available until used or canceled.`
                    : `Available during ${entity.team}'s turn when a move action is available.`;
        return { text, disabled: !canActivate || !hasTargets || !hasCoins, armed: false, status };
    }

    function getLagaxyButtonState(entity) {
        if (entity.isPreview) {
            return { text: "AVAILABLE AFTER SUMMON", disabled: true, armed: false, status: "Deploy Lagaxy before activating its tactical ability." };
        }
        if (getPendingUnitId("pendingLagaxyTeleportUnitId", entity.team) === entity.id) {
            return { text: "CANCEL TELEPORT", disabled: false, armed: true, status: "Choose an empty highlighted square in the three vertical attack columns. The 12-coin cost and activation action were already spent; canceling does not refund them." };
        }

        const canActivate = gameState.phase === "PLAY" &&
            entity.team === gameState.currentTurn &&
            canUseAction("move", entity.team);
        const hasCoins = gameState.cheatEnabled || gameState.coins[entity.team] >= 12;
        const text = !hasCoins
            ? "NEED 12 COINS"
            : canActivate
                ? gameState.cheatEnabled ? "SELECT TELEPORT · FREE" : "SELECT TELEPORT · 12 COINS"
                : "YOUR TURN ONLY";
        const status = !hasCoins
            ? "You need 12 coins to activate LAGAXY."
            : canActivate
                ? `${gameState.cheatEnabled ? "CHEAT MODE: no coins will be spent. " : "Costs 12 coins. "}Choose an empty square in the three vertical attack columns. Activation consumes one turn action. Choose an empty square in the three columns; the armed teleport remains available until used or canceled and deals 6 damage to adjacent enemies.`
                : `Available during ${entity.team}'s turn when a move action is available.`;
        return { text, disabled: !canActivate || !hasCoins, armed: false, status };
    }

    function getProjectQButtonState(entity, ability) {
        if (entity && !entity.isPreview && isUnitInNullZone(entity)) {
            return {
                text: "NULL ZONE · LOCKED",
                disabled: true,
                armed: false,
                status: "This unit is sealed inside NULL ZONE. Movement and tactical abilities are unavailable until the region collapses."
            };
        }
        const isQu = ability === "qu";
        const pendingId = getPendingUnitId(
            isQu ? "pendingProjectQQuUnitId" : "pendingProjectQXuUnitId",
            entity.team
        );
        const cost = isQu ? 13 : 3;
        const targets = isQu ? getProjectQQuTargets(entity) : getProjectQXuTargets(entity);
        const abilityName = isQu ? "QU" : "XU";

        if (entity?.isPreview) {
            return { text: `${abilityName} · ${cost} COINS`, disabled: true, armed: false };
        }
        if (pendingId === entity.id) {
            return {
                text: `CANCEL ${abilityName}`,
                disabled: false,
                armed: true,
                status: `${abilityName} is armed and will remain available across turns until used or canceled. The ${cost}-coin cost and activation action have already been spent; canceling does not refund them.`
            };
        }
        const canActivate = gameState.phase === "PLAY" &&
            entity.team === gameState.currentTurn &&
            canUseAction("move", entity.team);
        const hasCoins = gameState.cheatEnabled || gameState.coins[entity.team] >= cost;
        const hasTargets = targets.length > 0;
        const text = !hasTargets
            ? (isQu ? "NO UNITS IN RANGE" : "NO EDGE SQUARE AVAILABLE")
            : !hasCoins
                ? `NEED ${cost} COINS`
                : canActivate
                    ? gameState.cheatEnabled ? `SELECT ${abilityName} · FREE` : `SELECT ${abilityName} · ${cost} COINS`
                    : "YOUR TURN ONLY";
        const status = !hasTargets
            ? (isQu ? "QU has no enemy units within five squares." : "XU has no empty outer-edge square available.")
            : !hasCoins
                ? `You need ${cost} coins to activate ${abilityName}.`
                : canActivate
                    ? `${gameState.cheatEnabled ? "CHEAT MODE: no coins will be spent. " : `Costs ${cost} coins. `}Activation consumes one turn action. The target selection stays armed across turns until used or canceled.`
                    : `Available during ${entity.team}'s turn when a move action is available.`;
        return { text, disabled: !canActivate || !hasCoins || !hasTargets, armed: false, status };
    }

    function applyProjectQButtonState(button, entity, ability) {
        if (!button || !entity) return;
        const state = getProjectQButtonState(entity, ability);
        button.dataset.unitId = entity.isPreview ? "" : String(entity.id);
        button.textContent = state.text;
        button.disabled = state.disabled;
        button.classList.toggle("is-armed", state.armed);
    }

    function getNormalizedPieceId(entity) {
        return String(entity?.pieceId || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    }

    function hasTacticalAbility(entity) {
        const pieceId = getNormalizedPieceId(entity);
        return ["projectq", "raes", "kilikal", "lumin", "lagaxy", "fipler", "chromemac"].includes(pieceId);
    }

    function getTacticalAbilityState(entity) {
        if (entity && !entity.isPreview && isUnitInNullZone(entity)) {
            return {
                text: "NULL ZONE · LOCKED",
                disabled: true,
                armed: false,
                status: "This unit is sealed inside NULL ZONE. It cannot move or use tactical abilities until the region collapses."
            };
        }
        const pieceId = getNormalizedPieceId(entity);
        if (pieceId === "kilikal") return getKillustButtonState(entity);
        if (pieceId === "lumin") return getSolvernButtonState(entity);
        if (pieceId === "lagaxy") return getLagaxyButtonState(entity);
        if (pieceId === "fipler") return getFiplerButtonState(entity);
        if (pieceId === "chromemac") return getChromeMACButtonState(entity);
        return getHardcoreButtonState(entity);
    }

    function applyTacticalAbilityButtonState(button, entity) {
        if (!button || !entity) return;
        const state = getTacticalAbilityState(entity);
        button.dataset.unitId = entity.isPreview ? "" : String(entity.id);
        button.textContent = state.text;
        button.disabled = state.disabled;
        button.classList.toggle("is-armed", state.armed);
    }

    function updateInfoAbilityButton(entity) {
        const hasAbility = hasTacticalAbility(entity);
        const isProjectQ = entity?.pieceId === "projectq";
        const actions = elements.infoAbilityButton.closest(".unit-info-actions");
        if (isBlackoutActive()) {
            elements.infoAbilityButton.hidden = !hasAbility || isProjectQ;
            elements.projectQAbilityButtons.hidden = !isProjectQ;
            actions.hidden = !hasAbility;
            elements.infoAbilityButton.disabled = true;
            elements.infoProjectQQuButton.disabled = true;
            elements.infoProjectQXuButton.disabled = true;
            elements.infoAbilityButton.textContent = "BLACKOUT · DISABLED";
            elements.infoProjectQQuButton.textContent = "QU · DISABLED";
            elements.infoProjectQXuButton.textContent = "XU · DISABLED";
            elements.tacticalPopupButton.disabled = true;
            elements.tacticalPopupSecondaryButton.disabled = true;
            return;
        }
        elements.infoAbilityButton.hidden = !hasAbility || isProjectQ;
        elements.projectQAbilityButtons.hidden = !isProjectQ;
        actions.hidden = !hasAbility;
        if (hasAbility && isProjectQ) {
            applyProjectQButtonState(elements.infoProjectQQuButton, entity, "qu");
            applyProjectQButtonState(elements.infoProjectQXuButton, entity, "xu");
        } else if (hasAbility) {
            applyTacticalAbilityButtonState(elements.infoAbilityButton, entity);
        }

        if (tacticalPopupUnitId === entity?.id && hasAbility) {
            updateTacticalPopupContent(entity);
        } else if (tacticalPopupUnitId !== null && (!entity || tacticalPopupUnitId !== entity.id || !hasAbility)) {
            hideTacticalPopup();
        }
    }

    function showUnitInfo(entity) {
        if (!entity) {
            clearUnitInfo();
            return;
        }

        // Piece previews use no live unit id, so later board refreshes do not
        // accidentally replace or clear the selected summon preview.
        infoUnitId = entity.isPreview ? null : entity.id;
        elements.infoPanel.dataset.empty = "false";
        elements.infoName.textContent = entity.name || "Unknown unit";
        elements.infoTeam.textContent = `${entity.team || "NEUTRAL"} TEAM`;
        elements.infoTeam.dataset.team = entity.team || "NEUTRAL";
        elements.infoCoordinate.textContent = entity.coordinate || "";
        elements.infoHealth.textContent = entity.health ?? "—";
        elements.infoAttack.textContent = isBlackoutActive() ? 1 : (entity.attack ?? "—");
        elements.infoMovement.textContent = isBlackoutActive() ? 1 : (entity.movement ?? "—");
        elements.infoRange.textContent = isBlackoutActive() ? 1 : (entity.range ?? "—");
        elements.infoCost.textContent = entity.cost ?? "—";
        elements.infoDescription.textContent = entity.description || "No description available.";

        const imageSrc = entity.image || entity.images?.[entity.team] || "";
        if (imageSrc) {
            elements.infoImage.src = imageSrc;
            elements.infoImage.alt = `${entity.team || ""} ${entity.name || "unit"}`.trim();
        } else {
            elements.infoImage.removeAttribute("src");
            elements.infoImage.alt = "";
        }

        updateInfoAbilityButton(entity);
    }

    function showPiecePreview(piece, team) {
        if (!piece || !isValidTeam(team)) return;
        showUnitInfo({
            id: `preview-${team}-${piece.id}`,
            pieceId: piece.id,
            name: piece.name,
            team,
            coordinate: "NOT DEPLOYED",
            cost: piece.cost,
            health: piece.health,
            attack: piece.attack,
            movement: piece.movement,
            range: piece.range,
            description: piece.description || "No description available.",
            image: piece.images?.[team] || "",
            isPreview: true
        });
    }

    function refreshUnitInfo() {
        if (infoUnitId === null) return;
        const entity = gameState.units.find(unit => unit.id === infoUnitId);
        if (!entity) {
            clearUnitInfo();
            return;
        }
        showUnitInfo(entity);
    }

    function activateHardcore(unitId) {
        if (isBlackoutActive()) {
            setBoardHint("BLACKOUT is active. Tactical abilities are temporarily unavailable.");
            return false;
        }
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || unit.pieceId !== "raes" || unit.hardcoreArmed) return false;
        if (isUnitInNullZone(unit)) {
            setBoardHint("NULL ZONE has sealed this Raes. HARDCORE is unavailable until the region collapses.");
            return false;
        }

        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            setBoardHint("HARDCORE can only be activated for your Raes during your turn when an action is available.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!gameState.cheatEnabled && gameState.coins[unit.team] < 3) {
            setBoardHint("HARDCORE requires 3 coins.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!spendCoins(unit.team, 3)) return false;
        if (!useAction("move", unit.team)) {
            addCoins(unit.team, 3);
            return false;
        }

        unit.hardcoreArmed = true;
        gameState.selectedUnitId = unit.id;
        renderUnits({ type: "hardcore", unitId: unit.id });
        const chargeSquare = getBoardSquare(unit.row, unit.col);
        animateRaesHardcoreCharge(chargeSquare);
        showUnitInfo(unit);
        updateTacticalPopupContent(unit);
        setBoardHint(`${unit.team} Raes activated HARDCORE. One action and 3 coins were spent. The charge remains armed until its next successful landing, even across turns.`);
        window.dispatchEvent(new CustomEvent("nullfield:abilityactivated", {
            detail: { unit: { ...unit }, ability: "HARDCORE", coinCost: 3, actionCost: 1 }
        }));
        finishTurnIfReady();
        return true;
    }

    function activateKillust(unitId) {
        if (isBlackoutActive()) {
            setBoardHint("BLACKOUT is active. Tactical abilities are temporarily unavailable.");
            return false;
        }
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || unit.pieceId !== "kilikal" || unit.killustActive) return false;
        if (isUnitInNullZone(unit)) {
            setBoardHint("NULL ZONE has sealed this Kilikal. KILLUST is unavailable until the region collapses.");
            return false;
        }

        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            setBoardHint("KILLUST can only be activated for your Kilikal during its turn when an action is available.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!gameState.cheatEnabled && gameState.coins[unit.team] < 3) {
            setBoardHint("KILLUST requires 3 coins.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!spendCoins(unit.team, 3)) return false;
        if (!useAction("move", unit.team)) {
            addCoins(unit.team, 3);
            return false;
        }

        unit.killustActive = true;
        unit.killustUsedThisTurn = true;
        gameState.selectedUnitId = unit.id;
        renderUnits({ type: "killust", unitId: unit.id });
        const chargeSquare = getBoardSquare(unit.row, unit.col);
        animateKilikalKillustCharge(chargeSquare);
        showUnitInfo(unit);
        updateTacticalPopupContent(unit);
        setBoardHint(`${unit.team} Kilikal activated KILLUST. One action and 3 coins were spent. Its movement and attack range is now two orthogonal squares until its next successful move or attack, even across turns.`);
        window.dispatchEvent(new CustomEvent("nullfield:abilityactivated", {
            detail: { unit: { ...unit }, ability: "KILLUST", coinCost: 3, actionCost: 1, duration: "until-next-successful-action" }
        }));
        finishTurnIfReady();
        return true;
    }

    function activateSolvern(unitId) {
        if (isBlackoutActive()) {
            setBoardHint("BLACKOUT is active. Tactical abilities are temporarily unavailable.");
            return false;
        }
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || unit.pieceId !== "lumin") return false;
        if (isUnitInNullZone(unit)) {
            setBoardHint("NULL ZONE has sealed this Lumin. SOLVERN is unavailable until the region collapses.");
            return false;
        }

        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            setBoardHint("SOLVERN can only be activated for your Lumin during your turn when a move action is available.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        const targets = gameState.units.filter(candidate =>
            candidate.team === enemyOf(unit.team) &&
            candidate.row === unit.row &&
            !hasBarrierBetweenOnRow(unit, candidate)
        );
        if (targets.length === 0) {
            setBoardHint("SOLVERN cannot be activated because no enemy units are visible on the unobstructed part of Lumin's row.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }

        // spendCoins() already handles the CHEAT-mode cost bypass.
        // A separate balance check here would incorrectly block SOLVERN in CHEAT.
        if (!spendCoins(unit.team, 8)) {
            setBoardHint("SOLVERN requires 8 coins.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!useAction("move", unit.team)) {
            addCoins(unit.team, 8);
            return false;
        }

        const captured = [];
        const survivingHitIds = [];
        const successfulTargets = [];
        let fogMissCount = 0;
        const impactSquares = [];

        // Capture the clear firing lanes before any Barrier is removed by this
        // same activation, so the visual wave stops at the original wall tile.
        for (const direction of [-1, 1]) {
            for (let col = unit.col + direction; col >= 0 && col < BOARD_SIZE; col += direction) {
                const square = getBoardSquare(unit.row, col);
                const flareDelay = Math.abs(col - unit.col) * 18;
                animateLuminSolvernFlare(square, flareDelay);
                if (getUnitAt(unit.row, col)?.pieceId === "barrier") {
                    animateBarrierBlockImpact(square, flareDelay + 90);
                    break;
                }
            }
        }
        animateLuminSolvernCore(unit);

        for (const target of targets) {
            const targetSquare = getBoardSquare(target.row, target.col);
            if (!doesFogAttackHit(unit, target, 2, "SOLVERN")) {
                fogMissCount += 1;
                continue;
            }
            impactSquares.push({ row: target.row, col: target.col, isBarrier: target.pieceId === "barrier" });
            target.health -= 2;
            successfulTargets.push({ ...target });

            if (target.health <= 0) {
                animateCapturedPiece(targetSquare);
                captured.push({ ...target });
            } else {
                survivingHitIds.push(target.id);
            }
        }

        if (captured.length) {
            const capturedIds = new Set(captured.map(target => target.id));
            gameState.units = gameState.units.filter(candidate => !capturedIds.has(candidate.id));
            invalidateUnitPositionIndex();
        }

        // Only enemy units can be affected; each captured enemy grants +1 coin.
        const enemyCaptures = captured.filter(target => target.team !== unit.team).length;
        if (enemyCaptures > 0) addCoins(unit.team, enemyCaptures);

        gameState.selectedUnitId = unit.id;
        renderUnits({
            type: "solvern",
            unitId: unit.id,
            hitUnitIds: survivingHitIds
        });
        for (const pos of impactSquares) {
            const square = getBoardSquare(pos.row, pos.col);
            if (!pos.isBarrier) animateDamageImpact(square, 2);
        }
        const affectedCount = successfulTargets.length;
        const destroyedCount = captured.length;
        const message = `${affectedCount ? `SOLVERN dealt 2 damage to ${affectedCount} unit${affectedCount === 1 ? "" : "s"} on row ${BOARD_SIZE - unit.row}. ${destroyedCount} unit${destroyedCount === 1 ? " was" : "s were"} removed${enemyCaptures ? `; +${enemyCaptures} coin${enemyCaptures === 1 ? "" : "s"} for enemy capture${enemyCaptures === 1 ? "" : "s"}` : ""}.` : "SOLVERN failed to hit any target."}${fogMissCount ? ` Fog deflected ${fogMissCount} attack${fogMissCount === 1 ? "" : "s"}.` : ""}`;

        window.dispatchEvent(new CustomEvent("nullfield:abilityactivated", {
            detail: {
                unit: { ...unit },
                ability: "SOLVERN",
                coinCost: 8,
                damage: 2,
                actionCost: 1,
                affected: successfulTargets,
                missedCount: fogMissCount,
                captured,
                enemyCaptureReward: enemyCaptures
            }
        }));

        if (checkGameOver()) return true;

        showUnitInfo(unit);
        updateTacticalPopupContent(unit);
        setBoardHint(`${unit.team} Lumin activated SOLVERN. ${message}`);
        finishTurnIfReady();
        return true;
    }

    function activateLagaxyTeleport(unitId) {
        if (isBlackoutActive()) {
            setBoardHint("BLACKOUT is active. Tactical abilities are temporarily unavailable.");
            return false;
        }
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || unit.pieceId !== "lagaxy") return false;
        if (isUnitInNullZone(unit)) {
            setBoardHint("NULL ZONE has sealed this Lagaxy. TELEPORT is unavailable until the region collapses.");
            return false;
        }

        if (getPendingUnitId("pendingLagaxyTeleportUnitId", unit.team) === unit.id) {
            clearPendingUnitId("pendingLagaxyTeleportUnitId", unit.team, unit.id);
            updateBoardHighlights();
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            setBoardHint("LAGAXY teleport selection canceled. The 12-coin cost and activation action are not refunded.");
            return true;
        }

        const existingLagaxyPending = getPendingUnitId("pendingLagaxyTeleportUnitId", unit.team);
        if (existingLagaxyPending !== null && existingLagaxyPending !== unit.id) {
            setBoardHint("Your team already has a LAGAXY teleport armed. Use or cancel it before arming another.");
            return false;
        }
        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            setBoardHint("LAGAXY's tactical ability can only be activated during your turn when an action is available.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!gameState.cheatEnabled && gameState.coins[unit.team] < 12) {
            setBoardHint("LAGAXY's tactical ability requires 12 coins.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (getLagaxyTeleportTargets(unit).length === 0) {
            setBoardHint("LAGAXY has no empty square available in its three vertical attack columns.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!spendCoins(unit.team, 12)) return false;
        if (!useAction("move", unit.team)) {
            addCoins(unit.team, 12);
            return false;
        }

        gameState.pendingSummon = null;
        clearPendingActionsForUnit(unit.id);
        gameState.selectedUnitId = unit.id;
        setPendingUnitId("pendingLagaxyTeleportUnitId", unit.team, unit.id);
        hideTacticalPopup();
        renderSummonLists();
        renderUnits();
        showUnitInfo(unit);
        setBoardHint("LAGAXY TELEPORT ARMED: 12 coins and one action were spent. Choose an empty square in the three vertical attack columns when it is your turn; the selection remains active across turns until used or canceled.");
        finishTurnIfReady();
        return true;
    }

    function performLagaxyTeleport(unit, row, col) {
        if (isBlackoutActive() || !unit || isUnitInNullZone(unit) || unit.pieceId !== "lagaxy" ||
            getPendingUnitId("pendingLagaxyTeleportUnitId", unit.team) !== unit.id) return false;
        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn) return false;
        if (!containsPosition(getLagaxyTeleportTargets(unit), row, col)) {
            setBoardHint("Choose an empty highlighted square within Lagaxy's three vertical attack columns.");
            return false;
        }

        const fromRow = unit.row;
        const fromCol = unit.col;
        const fromCoordinate = unit.coordinate;
        const fromSquare = getBoardSquare(fromRow, fromCol);
        const fromRect = fromSquare?.getBoundingClientRect();

        animateLagaxyPortalGate(fromSquare, "out");
        unit.row = row;
        unit.col = col;
        unit.coordinate = getCoordinate(row, col);
        invalidateUnitPositionIndex();
        clearPendingUnitId("pendingLagaxyTeleportUnitId", unit.team, unit.id);

        const adjacentOffsets = [
            [-1, -1], [-1, 0], [-1, 1],
            [0, -1],           [0, 1],
            [1, -1],  [1, 0],  [1, 1]
        ];
        const affected = [];
        const captured = [];
        const hitUnitIds = [];
        let fogMissCount = 0;
        const impactSquares = [];

        for (const [dr, dc] of adjacentOffsets) {
            const targetRow = row + dr;
            const targetCol = col + dc;
            if (!inBounds(targetRow, targetCol) || !isSameOpeningBarrierSide(unit, { row: targetRow, col: targetCol })) continue;
            const target = getUnitAt(targetRow, targetCol);
            if (!target || target.team !== enemyOf(unit.team)) continue;

            const targetSquare = getBoardSquare(targetRow, targetCol);
            const before = { ...target };
            if (!doesFogAttackHit(unit, target, 6, "LAGAXY TELEPORT BLAST")) {
                fogMissCount += 1;
                continue;
            }
            target.health = Math.max(0, (Number(target.health) || 0) - 6);
            const destroyed = target.health <= 0;
            impactSquares.push({ row: targetRow, col: targetCol, destroyed, isBarrier: target.pieceId === "barrier" });

            if (destroyed) {
                animateLagaxyTacticalCapture(targetSquare);
                captured.push(before);
            } else {
                hitUnitIds.push(target.id);
            }
            affected.push({ target: before, damage: 6, healthAfter: target.health, destroyed });
        }

        // The tactical blast emits a blue pulse over all eight surrounding
        // squares, including empty squares, not only squares containing units.
        for (const [dr, dc] of adjacentOffsets) {
            const flashRow = row + dr;
            const flashCol = col + dc;
            if (!inBounds(flashRow, flashCol) || !isSameOpeningBarrierSide(unit, { row: flashRow, col: flashCol })) continue;
            const flashSquare = getBoardSquare(flashRow, flashCol);
            animateLagaxyTacticalFlash(flashSquare);
        }

        if (captured.length) {
            const capturedIds = new Set(captured.map(target => target.id));
            gameState.units = gameState.units.filter(candidate => !capturedIds.has(candidate.id));
            invalidateUnitPositionIndex();
        }

        const enemyCaptures = captured.filter(target => target.team !== unit.team).length;
        if (enemyCaptures > 0) addCoins(unit.team, enemyCaptures);

        renderUnits({
            type: "move",
            unitId: unit.id,
            fromRow,
            fromCol,
            fromRect,
            duration: 430,
            hitUnitIds
        });
        const arrivalSquare = getBoardSquare(row, col);
        animateLagaxyPortalGate(arrivalSquare, "in");
        for (const impact of impactSquares) {
            const square = getBoardSquare(impact.row, impact.col);
            if (impact.isBarrier) animateBarrierBlockImpact(square);
            else if (!impact.destroyed) animateDamageImpact(square, 6);
        }

        showUnitInfo(unit);
        updateTacticalPopupContent(unit);
        const message = affected.length
            ? `The blast dealt 6 damage to ${affected.length} unit${affected.length === 1 ? "" : "s"}${captured.length ? ` and removed ${captured.length}` : ""}${enemyCaptures ? `; +${enemyCaptures} coin${enemyCaptures === 1 ? "" : "s"} for enemy capture` : ""}.${fogMissCount ? ` Fog deflected ${fogMissCount} attack${fogMissCount === 1 ? "" : "s"}.` : ""}`
            : fogMissCount
                ? `Fog deflected all ${fogMissCount} attacks in the blast.`
                : "No units were in the eight surrounding squares, so the blast hit nothing.";
        setBoardHint(`${unit.team} Lagaxy teleported from ${fromCoordinate} to ${unit.coordinate}. ${message} The 12-coin cost and action were already paid when the ability was armed.`);

        window.dispatchEvent(new CustomEvent("nullfield:abilityactivated", {
            detail: {
                unit: { ...unit },
                ability: "LAGAXY",
                coinCost: 12,
                actionCost: 1,
                damage: 6,
                landing: { row, col, coordinate: unit.coordinate },
                affected,
                missedCount: fogMissCount,
                captured,
                enemyCaptureReward: enemyCaptures
            }
        }));

        if (!checkGameOver()) finishTurnIfReady();
        return true;
    }

    function activateFiplerHyperShot(unitId) {
        if (isBlackoutActive()) {
            setBoardHint("BLACKOUT is active. Tactical abilities are temporarily unavailable.");
            return false;
        }
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || unit.pieceId !== "fipler") return false;
        if (isUnitInNullZone(unit)) {
            setBoardHint("NULL ZONE has sealed this Fipler. HYPER SHOT is unavailable until the region collapses.");
            return false;
        }

        if (getPendingUnitId("pendingFiplerShotUnitId", unit.team) === unit.id) {
            clearPendingUnitId("pendingFiplerShotUnitId", unit.team, unit.id);
            updateBoardHighlights();
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            setBoardHint("HYPER SHOT selection canceled. The 7-coin cost and activation action are not refunded.");
            return true;
        }

        const existingFiplerPending = getPendingUnitId("pendingFiplerShotUnitId", unit.team);
        if (existingFiplerPending !== null && existingFiplerPending !== unit.id) {
            setBoardHint("Your team already has a HYPER SHOT armed. Use or cancel it before arming another.");
            return false;
        }
        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            setBoardHint("HYPER SHOT can only be activated during your turn when an action is available.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!gameState.cheatEnabled && gameState.coins[unit.team] < 7) {
            setBoardHint("HYPER SHOT requires 7 coins.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (getFiplerAvailableDirections(unit).length === 0) {
            setBoardHint("HYPER SHOT cannot be activated because there are no enemy units on any diagonal ray.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!spendCoins(unit.team, 7)) return false;
        if (!useAction("move", unit.team)) {
            addCoins(unit.team, 7);
            return false;
        }

        gameState.pendingSummon = null;
        clearPendingActionsForUnit(unit.id);
        gameState.selectedUnitId = unit.id;
        setPendingUnitId("pendingFiplerShotUnitId", unit.team, unit.id);
        hideTacticalPopup();
        renderSummonLists();
        renderUnits();
        showUnitInfo(unit);
        setBoardHint("FIPLER HYPER SHOT ARMED: 7 coins and one action were spent. Choose a highlighted diagonal direction on your turn; the shot deals 4 damage and remains armed across turns until used or canceled.");
        finishTurnIfReady();
        return true;
    }


        // Shared screen-space beam helper for effects that must stay aligned while the
    // board is zoomed or panned. It is deliberately visual-only.
    function createPieceScreenBeam(startSquare, endSquare, className, duration = 260, delay = 0) {
        if (!startSquare || !endSquare) return null;
        const startRect = startSquare.getBoundingClientRect();
        const endRect = endSquare.getBoundingClientRect();
        const startX = startRect.left + startRect.width / 2;
        const startY = startRect.top + startRect.height / 2;
        const endX = endRect.left + endRect.width / 2;
        const endY = endRect.top + endRect.height / 2;
        const beam = document.createElement("div");
        beam.className = className;
        beam.style.left = `${startX}px`;
        beam.style.top = `${startY}px`;
        beam.style.width = `${Math.max(1, Math.hypot(endX - startX, endY - startY))}px`;
        beam.style.setProperty("--piece-beam-angle", `${Math.atan2(endY - startY, endX - startX) * 180 / Math.PI}deg`);
        beam.style.setProperty("--piece-beam-duration", `${duration}ms`);
        if (delay > 0) beam.style.setProperty("--chromemac-beam-delay", `${delay}ms`);
        beam.setAttribute("aria-hidden", "true");
        document.body.appendChild(beam);
        const cleanup = () => { if (beam.isConnected) beam.remove(); };
        beam.addEventListener("animationend", cleanup, { once: true });
        window.setTimeout(cleanup, duration + Math.max(0, delay) + 180);
        return beam;
    }

    function createFiplerScreenBeam(startSquare, endSquare, className, duration = 220) {
        if (!startSquare || !endSquare) return null;
        const startRect = startSquare.getBoundingClientRect();
        const endRect = endSquare.getBoundingClientRect();
        const startX = startRect.left + startRect.width / 2;
        const startY = startRect.top + startRect.height / 2;
        const endX = endRect.left + endRect.width / 2;
        const endY = endRect.top + endRect.height / 2;
        const dx = endX - startX;
        const dy = endY - startY;
        const beam = document.createElement("div");
        beam.className = className;
        beam.style.left = `${startX}px`;
        beam.style.top = `${startY}px`;
        beam.style.width = `${Math.max(1, Math.hypot(dx, dy))}px`;
        beam.style.setProperty("--fipler-angle", `${Math.atan2(dy, dx) * 180 / Math.PI}deg`);
        beam.style.setProperty("--fipler-duration", `${duration}ms`);
        beam.setAttribute("aria-hidden", "true");
        document.body.appendChild(beam);
        window.setTimeout(() => {
            if (beam.isConnected) beam.remove();
        }, duration + 160);
        return beam;
    }

    // Fipler's ordinary attack is a compact, high-velocity precision shot.
    function animateFiplerBasicShot(attackerSquare, targetSquare) {
        if (!attackerSquare || !targetSquare) return;
        createFiplerScreenBeam(attackerSquare, targetSquare, "fipler-basic-shot-beam", 175);
        addTimedSquareEffect(attackerSquare, "fipler-muzzle-flash", 300);
        addTimedSquareEffect(attackerSquare, "fipler-recoil-spark", 360);
        addTimedSquareEffect(targetSquare, "fipler-basic-impact", 430);
        addTimedSquareEffect(targetSquare, "fipler-dash-arrival", 390);
    }

    function animateFiplerWeaponRecoil(square) {
        const image = square?.querySelector(".board-piece-image");
        if (!image || typeof image.animate !== "function") return;
        image.animate([
            { transform: "translate(0, 0) scale(1)", filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" },
            { transform: "translate(-2px, 1px) scale(.96) rotate(-2deg)", filter: "brightness(1.65) drop-shadow(0 0 11px rgba(218,190,255,.88))", offset: .28 },
            { transform: "translate(1px, 0) scale(1.035)", filter: "brightness(1.28) drop-shadow(0 0 7px rgba(174,126,255,.68))", offset: .62 },
            { transform: "translate(0, 0) scale(1)", filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
        ], { duration: 235, easing: "cubic-bezier(.12,.82,.2,1)" });
    }

    // A faint silhouette and directional streak make Fipler's one-square
    // diagonal movement feel quick and aerodynamic without obscuring the board.
    function animateFiplerMoveTrail(square, fromRow, fromCol, toRow, toCol) {
        if (!square) return;
        const original = square.querySelector(".board-piece-image");
        if (original) {
            const afterimage = original.cloneNode(true);
            afterimage.className = "fipler-move-afterimage";
            afterimage.removeAttribute("alt");
            afterimage.setAttribute("aria-hidden", "true");
            afterimage.draggable = false;
            square.appendChild(afterimage);
            afterimage.addEventListener("animationend", () => afterimage.remove(), { once: true });
            window.setTimeout(() => {
                if (afterimage.isConnected) afterimage.remove();
            }, 330);
        }
        const streak = addTimedSquareEffect(square, "fipler-move-streak", 300);
        if (streak) {
            const dx = toCol - fromCol;
            const dy = toRow - fromRow;
            streak.style.setProperty("--fipler-move-angle", `${Math.atan2(dy, dx) * 180 / Math.PI}deg`);
        }
    }

    function animateFiplerPrecisionImpact(square) {
        addTimedSquareEffect(square, "fipler-precision-impact", 520);
    }

    // ALIPADRA: dusty western movement, a sharp quick-draw strike, and
    // a sheriff-star capture burst. These effects are visual-only.
    function animateAlipadraMoveTrail(fromSquare, toSquare, drawTrail = true) {
        if (!fromSquare || !toSquare) return;

        const original = fromSquare.querySelector(".board-piece-image");
        if (original) {
            const afterimage = original.cloneNode(true);
            afterimage.className = "alipadra-move-afterimage";
            afterimage.removeAttribute("alt");
            afterimage.setAttribute("aria-hidden", "true");
            afterimage.draggable = false;
            fromSquare.appendChild(afterimage);
            const cleanup = () => { if (afterimage.isConnected) afterimage.remove(); };
            afterimage.addEventListener("animationend", cleanup, { once: true });
            window.setTimeout(cleanup, 390);
        }

        addTimedSquareEffect(fromSquare, "alipadra-dust-kickup", 520);
        if (drawTrail) createPieceScreenBeam(fromSquare, toSquare, "alipadra-dust-trail", 330);
    }

    function animateAlipadraLanding(square) {
        addTimedSquareEffect(square, "alipadra-landing-dust", 650);
    }

    function animateAlipadraQuickdraw(fromSquare, toSquare) {
        if (!fromSquare || !toSquare) return;
        createPieceScreenBeam(fromSquare, toSquare, "alipadra-quickdraw-tracer", 205);
        addTimedSquareEffect(fromSquare, "alipadra-quickdraw-muzzle", 390);
        const image = fromSquare.querySelector(".board-piece-image");
        if (image && typeof image.animate === "function") {
            image.animate([
                { transform: "translate(0,0) scale(1) rotate(0deg)", filter: "brightness(1)" },
                { transform: "translate(-3px,1px) scale(.91) rotate(-3deg)", filter: "brightness(1.65) sepia(.2) drop-shadow(0 0 9px rgba(242,190,104,.88))", offset: .32 },
                { transform: "translate(1px,0) scale(1.045) rotate(1deg)", filter: "brightness(1.28) drop-shadow(0 0 6px rgba(219,164,91,.62))", offset: .68 },
                { transform: "translate(0,0) scale(1) rotate(0deg)", filter: "brightness(1)" }
            ], { duration: 245, easing: "cubic-bezier(.12,.82,.2,1)" });
        }
    }

    function animateAlipadraCapturedPiece(square) {
        const original = square?.querySelector(".board-piece-image");
        if (original) {
            const rect = original.getBoundingClientRect();
            const ghost = original.cloneNode(true);
            ghost.className = "alipadra-capture-ghost";
            ghost.removeAttribute("alt");
            ghost.setAttribute("aria-hidden", "true");
            ghost.draggable = false;
            ghost.style.left = `${rect.left}px`;
            ghost.style.top = `${rect.top}px`;
            ghost.style.width = `${rect.width}px`;
            ghost.style.height = `${rect.height}px`;
            document.body.appendChild(ghost);
            const cleanup = () => { if (ghost.isConnected) ghost.remove(); };
            ghost.addEventListener("animationend", cleanup, { once: true });
            window.setTimeout(cleanup, 620);
        }

        const burst = addTimedSquareEffect(square, "alipadra-capture-burst", 760);
        if (burst) {
            for (let index = 0; index < 8; index += 1) {
                const spark = document.createElement("span");
                spark.className = "alipadra-capture-spark";
                spark.style.setProperty("--alipadra-spark-angle", `${index * 45 + 10}deg`);
                spark.style.setProperty("--alipadra-spark-delay", `${(index % 4) * 18}ms`);
                burst.appendChild(spark);
            }
        }
    }

    function animateAlipadraImpact(square, damage) {
        addTimedSquareEffect(square, "alipadra-quickdraw-impact", 560);
        animateDamageImpact(square, damage);
    }

    function animateFiplerHyperShotRay(unit, ray) {
        const sourceSquare = getBoardSquare(unit.row, unit.col);
        const endpoint = ray[ray.length - 1];
        const endSquare = endpoint && getBoardSquare(endpoint.row, endpoint.col);

        // A brief scope-lock pulse and a charged core precede one continuous beam to the edge.
        addTimedSquareEffect(sourceSquare, "fipler-hypershot-lock", 640);
        addTimedSquareEffect(sourceSquare, "fipler-hypershot-charge", 760);
        if (sourceSquare && endSquare) {
            createFiplerScreenBeam(sourceSquare, endSquare, "fipler-hypershot-beam", 470);
        }

        ray.forEach((pos, index) => {
            const square = getBoardSquare(pos.row, pos.col);
            if (!square) return;
            const flash = document.createElement("span");
            flash.className = "fipler-hypershot-flash";
            flash.style.animationDelay = `${index * 13}ms`;
            square.appendChild(flash);
            flash.addEventListener("animationend", () => flash.remove(), { once: true });

            const tileUnit = getUnitAt(pos.row, pos.col);
            if (tileUnit?.pieceId === "barrier") {
                animateBarrierBlockImpact(square, index * 13 + 170);
            }
        });
    }

    function performFiplerHyperShot(unit, row, col) {
        if (isBlackoutActive() || !unit || isUnitInNullZone(unit) || unit.pieceId !== "fipler" ||
            getPendingUnitId("pendingFiplerShotUnitId", unit.team) !== unit.id) return false;
        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn) return false;

        const rowDiff = row - unit.row;
        const colDiff = col - unit.col;
        if (rowDiff === 0 || Math.abs(rowDiff) !== Math.abs(colDiff)) {
            setBoardHint("Choose a highlighted square on one of Fipler's four diagonal rays.");
            return false;
        }

        const dr = Math.sign(rowDiff);
        const dc = Math.sign(colDiff);
        const ray = getFiplerShotRay(unit, dr, dc);
        const targets = getFiplerShotTargets(unit, dr, dc);
        if (targets.length === 0) {
            setBoardHint("There are no enemy units along that diagonal. Choose another highlighted direction.");
            return false;
        }
        clearPendingUnitId("pendingFiplerShotUnitId", unit.team, unit.id);
        const captured = [];
        const survivingHitIds = [];
        const affected = [];
        let fogMissCount = 0;
        animateFiplerHyperShotRay(unit, ray);

        for (const target of targets) {
            const before = { ...target };
            const targetSquare = getBoardSquare(target.row, target.col);
            if (!doesFogAttackHit(unit, target, 4, "FIPLER HYPER SHOT")) {
                fogMissCount += 1;
                continue;
            }
            target.health -= 4;
            const destroyed = target.health <= 0;
            affected.push({ target: before, damage: 4, healthAfter: Math.max(0, target.health), destroyed });
            if (target.pieceId !== "barrier") {
                animateDamageImpact(targetSquare, 4);
                animateFiplerPrecisionImpact(targetSquare);
            }

            if (destroyed) {
                animateCapturedPiece(targetSquare);
                captured.push(target);
            } else {
                survivingHitIds.push(target.id);
            }
        }

        if (captured.length) {
            const capturedIds = new Set(captured.map(target => target.id));
            gameState.units = gameState.units.filter(candidate => !capturedIds.has(candidate.id));
            invalidateUnitPositionIndex();
            addCoins(unit.team, captured.length);
        }

        gameState.selectedUnitId = unit.id;
        renderUnits({ type: "fipler-hypershot", unitId: unit.id, hitUnitIds: survivingHitIds });
        window.dispatchEvent(new CustomEvent("nullfield:abilityactivated", {
            detail: {
                unit: { ...unit },
                ability: "HYPER SHOT",
                coinCost: 7,
                actionCost: 1,
                damage: 4,
                direction: { row: dr, col: dc },
                affected: affected.map(item => ({ ...item.target, healthAfter: item.healthAfter, destroyed: item.destroyed })),
                missedCount: fogMissCount,
                captured: captured.map(target => ({ ...target })),
                enemyCaptureReward: captured.length
            }
        }));

        const destroyedCount = captured.length;
        const rayName = dr < 0 ? (dc < 0 ? "northwest" : "northeast") : (dc < 0 ? "southwest" : "southeast");
        const shotMessage = affected.length
            ? `${affected.length} enemy unit${affected.length === 1 ? "" : "s"} took 4 damage; ${destroyedCount} captured${destroyedCount ? `, +${destroyedCount} coin${destroyedCount === 1 ? "" : "s"}` : ""}.`
            : fogMissCount
                ? `every target was missed in Fog (${fogMissCount} miss${fogMissCount === 1 ? "" : "es"}).`
                : "there were no valid targets.";
        setBoardHint(`${unit.team} Fipler fired HYPER SHOT ${rayName}. ${shotMessage}${fogMissCount && affected.length ? ` Fog deflected ${fogMissCount} attack${fogMissCount === 1 ? "" : "s"}.` : ""}`);

        if (checkGameOver()) return true;
        showUnitInfo(unit);
        updateTacticalPopupContent(unit);
        return true;
    }

    function activateProjectQQu(unitId) {
        if (isBlackoutActive()) {
            setBoardHint("BLACKOUT is active. Tactical abilities are temporarily unavailable.");
            return false;
        }
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || unit.pieceId !== "projectq") return false;
        if (isUnitInNullZone(unit)) {
            setBoardHint("NULL ZONE has sealed Project. Q. QU and XU are unavailable until the region collapses.");
            return false;
        }

        if (getPendingUnitId("pendingProjectQQuUnitId", unit.team) === unit.id) {
            clearPendingUnitId("pendingProjectQQuUnitId", unit.team, unit.id);
            updateBoardHighlights();
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            setBoardHint("PROJECT. Q QU selection canceled. The 13-coin cost and activation action are not refunded.");
            return true;
        }
        if (getPendingUnitId("pendingProjectQXuUnitId", unit.team) !== null) {
            setBoardHint("XU is already armed. Use it or cancel it before activating QU.");
            return false;
        }
        const existingQuPending = getPendingUnitId("pendingProjectQQuUnitId", unit.team);
        if (existingQuPending !== null && existingQuPending !== unit.id) {
            setBoardHint("Your team already has a QU selection armed. Use or cancel it before arming another.");
            return false;
        }
        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            setBoardHint("QU can only be activated by your Project. Q during its turn when an action is available.");
            return false;
        }
        if (!gameState.cheatEnabled && gameState.coins[unit.team] < 13) {
            setBoardHint("QU requires 13 coins.");
            return false;
        }
        if (getProjectQQuTargets(unit).length === 0) {
            setBoardHint("QU has no enemy units within its five-square radius.");
            return false;
        }
        if (!spendCoins(unit.team, 13)) return false;
        if (!useAction("move", unit.team)) {
            addCoins(unit.team, 13);
            return false;
        }

        gameState.pendingSummon = null;
        clearPendingActionsForUnit(unit.id);
        setPendingUnitId("pendingProjectQQuUnitId", unit.team, unit.id);
        gameState.selectedUnitId = unit.id;
        hideTacticalPopup();
        renderSummonLists();
        renderUnits();
        showUnitInfo(unit);
        setBoardHint("PROJECT. Q · QU ARMED: 13 coins and one action were spent. Choose an enemy within five tiles on your turn; the selection remains active across turns until used or canceled.");
        finishTurnIfReady();
        return true;
    }

    function performProjectQQu(unit, row, col) {
        if (isBlackoutActive() || !unit || isUnitInNullZone(unit) || unit.pieceId !== "projectq" ||
            getPendingUnitId("pendingProjectQQuUnitId", unit.team) !== unit.id) return false;
        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn) return false;
        if (!containsPosition(getProjectQQuTargets(unit), row, col)) {
            setBoardHint("QU can only remove an enemy unit within five tiles of Project. Q.");
            return false;
        }
        const target = getUnitAt(row, col);
        if (!target || target.id === unit.id || target.team !== enemyOf(unit.team)) {
            setBoardHint("QU can only remove an enemy unit within five tiles of Project. Q.");
            updateBoardHighlights();
            return false;
        }

        const sourceSquare = getBoardSquare(unit.row, unit.col);
        const targetSquare = getBoardSquare(row, col);
        const targetSnapshot = { ...target };
        if (!doesFogAttackHit(unit, target, 0, "PROJECT. Q QU")) {
            clearPendingUnitId("pendingProjectQQuUnitId", unit.team, unit.id);
            gameState.selectedUnitId = unit.id;
            renderUnits();
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            setBoardHint(`${unit.team} Project. Q used QU, but Fog scattered the strike. ${target.name} was not removed.`);
            return true;
        }
        animateProjectQQu(sourceSquare, targetSquare);
        gameState.units = gameState.units.filter(candidate => candidate.id !== target.id);
        invalidateUnitPositionIndex();
        clearPendingUnitId("pendingProjectQQuUnitId", unit.team, unit.id);
        gameState.selectedUnitId = unit.id;
        renderUnits();

        window.dispatchEvent(new CustomEvent("nullfield:abilityactivated", {
            detail: {
                unit: { ...unit },
                ability: "QU",
                coinCost: 13,
                actionCost: 1,
                target: targetSnapshot,
                removed: targetSnapshot,
                enemyCaptureReward: 0
            }
        }));

        if (checkGameOver()) return true;
        showUnitInfo(unit);
        updateTacticalPopupContent(unit);
        setBoardHint(`${unit.team} Project. Q used QU and erased ${targetSnapshot.team} ${targetSnapshot.name} at ${targetSnapshot.coordinate}. The 13-coin cost and action were already paid when QU was armed.`);
        return true;
    }

    function activateProjectQXu(unitId) {
        if (isBlackoutActive()) {
            setBoardHint("BLACKOUT is active. Tactical abilities are temporarily unavailable.");
            return false;
        }
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || unit.pieceId !== "projectq") return false;
        if (isUnitInNullZone(unit)) {
            setBoardHint("NULL ZONE has sealed Project. Q. QU and XU are unavailable until the region collapses.");
            return false;
        }

        if (getPendingUnitId("pendingProjectQXuUnitId", unit.team) === unit.id) {
            clearPendingUnitId("pendingProjectQXuUnitId", unit.team, unit.id);
            updateBoardHighlights();
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            setBoardHint("PROJECT. Q XU selection canceled. The 3-coin cost and activation action are not refunded.");
            return true;
        }
        if (getPendingUnitId("pendingProjectQQuUnitId", unit.team) !== null) {
            setBoardHint("QU is already armed. Use it or cancel it before activating XU.");
            return false;
        }
        const existingXuPending = getPendingUnitId("pendingProjectQXuUnitId", unit.team);
        if (existingXuPending !== null && existingXuPending !== unit.id) {
            setBoardHint("Your team already has an XU selection armed. Use or cancel it before arming another.");
            return false;
        }
        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            setBoardHint("XU can only be activated by your Project. Q during its turn when an action is available.");
            return false;
        }
        if (!gameState.cheatEnabled && gameState.coins[unit.team] < 3) {
            setBoardHint("XU requires 3 coins.");
            return false;
        }
        if (getProjectQXuTargets(unit).length === 0) {
            setBoardHint("XU has no empty outer-edge square available.");
            return false;
        }
        if (!spendCoins(unit.team, 3)) return false;
        if (!useAction("move", unit.team)) {
            addCoins(unit.team, 3);
            return false;
        }

        gameState.pendingSummon = null;
        clearPendingActionsForUnit(unit.id);
        setPendingUnitId("pendingProjectQXuUnitId", unit.team, unit.id);
        gameState.selectedUnitId = unit.id;
        hideTacticalPopup();
        renderSummonLists();
        renderUnits();
        showUnitInfo(unit);
        setBoardHint("PROJECT. Q · XU ARMED: 3 coins and one action were spent. Choose an empty square along the board edge on your turn; the selection remains active across turns until used or canceled.");
        finishTurnIfReady();
        return true;
    }

    function performProjectQXu(unit, row, col) {
        if (isBlackoutActive() || !unit || isUnitInNullZone(unit) || unit.pieceId !== "projectq" ||
            getPendingUnitId("pendingProjectQXuUnitId", unit.team) !== unit.id) return false;
        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn) return false;
        if (!containsPosition(getProjectQXuTargets(unit), row, col)) {
            setBoardHint("XU can only land on an empty square along the outer edge of the board.");
            return false;
        }

        const fromRow = unit.row;
        const fromCol = unit.col;
        const fromCoordinate = unit.coordinate;
        const fromSquare = getBoardSquare(fromRow, fromCol);
        const fromRect = fromSquare?.getBoundingClientRect();
        const destinationSquare = getBoardSquare(row, col);

        animateProjectQXu(fromSquare, destinationSquare);
        unit.row = row;
        unit.col = col;
        unit.coordinate = getCoordinate(row, col);
        invalidateUnitPositionIndex();
        clearPendingUnitId("pendingProjectQXuUnitId", unit.team, unit.id);
        gameState.selectedUnitId = unit.id;
        renderUnits({
            type: "projectq-xu",
            unitId: unit.id,
            fromRow,
            fromCol,
            fromRect,
            duration: 620
        });
        showUnitInfo(unit);
        updateTacticalPopupContent(unit);
        setBoardHint(`${unit.team} Project. Q used XU to fold from ${fromCoordinate} to ${unit.coordinate}. The 3-coin cost and action were already paid when XU was armed.`);
        window.dispatchEvent(new CustomEvent("nullfield:abilityactivated", {
            detail: {
                unit: { ...unit },
                ability: "XU",
                coinCost: 3,
                actionCost: 1,
                from: fromCoordinate,
                to: unit.coordinate,
                landing: { row, col, coordinate: unit.coordinate }
            }
        }));
        if (!checkGameOver()) finishTurnIfReady();
        return true;
    }

    function activateChromeMACEnfuse(unitId) {
        if (isBlackoutActive()) {
            setBoardHint("BLACKOUT is active. Tactical abilities are temporarily unavailable.");
            return false;
        }
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || unit.pieceId !== "chromemac") return false;
        if (isUnitInNullZone(unit)) {
            setBoardHint("NULL ZONE has sealed this ChromeMAC. ENFUSE is unavailable until the region collapses.");
            return false;
        }

        if (gameState.phase !== "PLAY" || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            setBoardHint("ENFUSE can only be activated for your ChromeMAC during its team's turn when a move action is available.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!gameState.cheatEnabled && gameState.coins[unit.team] < 8) {
            setBoardHint("ENFUSE requires 8 coins.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }

        const targets = getChromeMACEnfuseTargets(unit);
        if (targets.length === 0) {
            setBoardHint("ENFUSE cannot be activated because there are no enemy units within its three-square radius.");
            showUnitInfo(unit);
            updateTacticalPopupContent(unit);
            return false;
        }
        if (!spendCoins(unit.team, 8)) return false;
        if (!useAction("move", unit.team)) {
            addCoins(unit.team, 8);
            return false;
        }

        const sourceSquare = getBoardSquare(unit.row, unit.col);
        addTimedSquareEffect(sourceSquare, "chromemac-enfuse-core", 930);

        const affected = [];
        const captured = [];
        const hitUnitIds = [];
        let fogMissCount = 0;
        for (let index = 0; index < targets.length; index += 1) {
            const target = targets[index];
            const before = { ...target };
            const targetSquare = getBoardSquare(target.row, target.col);
            if (!doesFogAttackHit(unit, target, 4, "CHROMEMAC ENFUSE")) {
                fogMissCount += 1;
                continue;
            }
            createPieceScreenBeam(sourceSquare, targetSquare, "chromemac-enfuse-beam", 390 + index * 12, index * 22);
            const impact = addTimedSquareEffect(targetSquare, "chromemac-enfuse-impact", 760 + index * 25);
            if (impact) impact.style.setProperty("--chromemac-effect-delay", `${index * 25}ms`);

            target.health = Math.max(0, (Number(target.health) || 0) - 4);
            const destroyed = target.health <= 0;
            if (target.pieceId === "barrier") animateBarrierBlockImpact(targetSquare);
            else animateChromeMACDamageImpact(targetSquare, 4);
            if (destroyed) {
                animateChromeMACCapturedPiece(targetSquare);
                captured.push(before);
            } else {
                hitUnitIds.push(target.id);
            }
            affected.push({ target: before, damage: 4, healthAfter: target.health, destroyed });

            window.dispatchEvent(new CustomEvent("nullfield:unitattacked", {
                detail: {
                    attacker: { ...unit },
                    target: { ...before, health: target.health },
                    damage: 4,
                    destroyed,
                    coinReward: destroyed && before.team !== unit.team ? 1 : 0,
                    attackerFrom: unit.coordinate,
                    attackerTo: unit.coordinate,
                    ability: "ENFUSE"
                }
            }));
        }

        if (captured.length) {
            const capturedIds = new Set(captured.map(target => target.id));
            gameState.units = gameState.units.filter(candidate => !capturedIds.has(candidate.id));
            invalidateUnitPositionIndex();
        }
        const enemyCaptureReward = captured.filter(target => target.team !== unit.team).length;
        if (enemyCaptureReward > 0) addCoins(unit.team, enemyCaptureReward);

        renderUnits({ hitUnitIds, chromeMACHitUnitIds: hitUnitIds });
        window.dispatchEvent(new CustomEvent("nullfield:abilityactivated", {
            detail: {
                unit: { ...unit },
                ability: "ENFUSE",
                coinCost: 8,
                actionCost: 1,
                damage: 4,
                radius: 3,
                affected,
                missedCount: fogMissCount,
                captured,
                enemyCaptureReward
            }
        }));

        if (checkGameOver()) return true;

        showUnitInfo(unit);
        updateTacticalPopupContent(unit);
        const message = affected.length
            ? `ENFUSE dealt 4 damage to ${affected.length} enemy unit${affected.length === 1 ? "" : "s"} within a three-square radius. ${captured.length} unit${captured.length === 1 ? " was" : "s were"} removed${enemyCaptureReward ? `; +${enemyCaptureReward} coin${enemyCaptureReward === 1 ? "" : "s"} for enemy capture${enemyCaptureReward === 1 ? "" : "s"}` : ""}.${fogMissCount ? ` Fog deflected ${fogMissCount} attack${fogMissCount === 1 ? "" : "s"}.` : ""}`
            : fogMissCount
                ? `ENFUSE found targets within its radius, but every strike was deflected by Fog (${fogMissCount} miss${fogMissCount === 1 ? "" : "es"}).`
                : "ENFUSE activated, but no enemy units were within its three-square radius.";
        setBoardHint(`${unit.team} ChromeMAC activated ENFUSE. ${message}`);
        finishTurnIfReady();
        return true;
    }

    function activateTacticalAbility(unitId) {
        if (isBlackoutActive()) {
            setBoardHint("BLACKOUT is active. Tactical abilities are temporarily unavailable.");
            return false;
        }
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || isUnitInNullZone(unit) || isComputerTurn(gameState.currentTurn)) return false;
        if (unit.pieceId === "kilikal") return activateKillust(unitId);
        if (unit.pieceId === "raes") return activateHardcore(unitId);
        if (unit.pieceId === "lumin") return activateSolvern(unitId);
        if (unit.pieceId === "lagaxy") return activateLagaxyTeleport(unitId);
        if (unit.pieceId === "fipler") return activateFiplerHyperShot(unitId);
        if (unit.pieceId === "chromemac") return activateChromeMACEnfuse(unitId);
        if (unit.pieceId === "projectq") return activateProjectQQu(unitId);
        return false;
    }

    function updateTacticalPopupContent(unit) {
        if (!hasTacticalAbility(unit)) return;

        if (unit.pieceId === "projectq") {
            const quState = getProjectQButtonState(unit, "qu");
            const xuState = getProjectQButtonState(unit, "xu");
            elements.tacticalPopupTitle.textContent = `${unit.team} PROJECT. Q · QU / XU`;
            elements.tacticalPopupDescription.textContent = "QU costs 13 coins and removes one enemy within five squares. XU costs 3 coins and teleports to an empty board-edge square. Activating either ability spends one action; target selection stays armed across turns until used or canceled.";
            elements.tacticalPopupStatus.textContent = `QU: ${quState.armed ? "ARMED · WAITING FOR TARGET" : quState.disabled ? quState.text : "READY"}  ·  XU: ${xuState.armed ? "ARMED · WAITING FOR TARGET" : xuState.disabled ? xuState.text : "READY"}`;
            elements.tacticalPopupButton.dataset.unitId = String(unit.id);
            elements.tacticalPopupButton.textContent = quState.text;
            elements.tacticalPopupButton.disabled = quState.disabled;
            elements.tacticalPopupButton.classList.toggle("is-armed", quState.armed);
            elements.tacticalPopupSecondaryButton.hidden = false;
            elements.tacticalPopupSecondaryButton.dataset.unitId = String(unit.id);
            elements.tacticalPopupSecondaryButton.textContent = xuState.text;
            elements.tacticalPopupSecondaryButton.disabled = xuState.disabled;
            elements.tacticalPopupSecondaryButton.classList.toggle("is-armed", xuState.armed);
            return;
        }

        elements.tacticalPopupSecondaryButton.hidden = true;
        const state = getTacticalAbilityState(unit);
        if (unit.pieceId === "kilikal") {
            elements.tacticalPopupTitle.textContent = `${unit.team} KILIKAL · KILLUST`;
            elements.tacticalPopupDescription.textContent = "Spend 3 coins and one action to extend Kilikal's movement and attack range to two orthogonal squares. The effect remains armed across turns until its next successful move or attack.";
        } else if (unit.pieceId === "lumin") {
            elements.tacticalPopupTitle.textContent = `${unit.team} LUMIN · SOLVERN`;
            elements.tacticalPopupDescription.textContent = "Spend 8 coins and one action to deal 2 damage to enemy units on Lumin's horizontal row.";
        } else if (unit.pieceId === "lagaxy") {
            elements.tacticalPopupTitle.textContent = `${unit.team} LAGAXY · TELEPORT BLAST`;
            elements.tacticalPopupDescription.textContent = "Spend 12 coins and one action, then choose an empty square in Lagaxy's three vertical attack columns. Teleport there and deal 6 damage to enemy units in the eight surrounding squares. The selection stays armed across turns until used or canceled.";
        } else if (unit.pieceId === "fipler") {
            elements.tacticalPopupTitle.textContent = `${unit.team} FIPLER · HYPER SHOT`;
            elements.tacticalPopupDescription.textContent = "Spend 7 coins and one action, then choose one diagonal direction. HYPER SHOT deals 4 damage to every enemy unit along that ray, passing through ordinary units. A Barrier stops the shot. The selection stays armed across turns until used or canceled.";
        } else if (getNormalizedPieceId(unit) === "chromemac") {
            elements.tacticalPopupTitle.textContent = `${unit.team} CHROMEMAC · ENFUSE`;
            elements.tacticalPopupDescription.textContent = "Spend 8 coins and one action to deal 4 damage to enemy units only within a three-square radius. Allied units are unaffected.";
        } else {
            elements.tacticalPopupTitle.textContent = `${unit.team} RAES · HARDCORE`;
            elements.tacticalPopupDescription.textContent = "Spend 3 coins and one action to arm the next successful move or capture. On landing, deal 1 damage to every enemy unit in the surrounding 8 squares. The charge remains active across turns until used.";
        }
        elements.tacticalPopupStatus.textContent = state.status;
        applyTacticalAbilityButtonState(elements.tacticalPopupButton, unit);
    }

    function hideTacticalPopup() {
        if (!elements.tacticalPopup) return;
        elements.tacticalPopup.hidden = true;
        tacticalPopupUnitId = null;
    }

    function showTacticalPopup(unit, square) {
        if (isBlackoutActive() || isUnitInNullZone(unit) || !hasTacticalAbility(unit) || !elements.tacticalPopup) {
            hideTacticalPopup();
            return;
        }

        tacticalPopupUnitId = unit.id;
        elements.tacticalPopup.hidden = false;
        updateTacticalPopupContent(unit);

        const rect = square.getBoundingClientRect();
        const popupRect = elements.tacticalPopup.getBoundingClientRect();
        const margin = 12;
        const gap = 12;
        const popupWidth = popupRect.width || 292;
        let left = rect.right + gap;
        if (left + popupWidth > window.innerWidth - margin) {
            left = rect.left - popupWidth - gap;
        }
        left = Math.max(margin, Math.min(left, window.innerWidth - popupWidth - margin));

        const popupHeight = popupRect.height || 190;
        let top = rect.top + rect.height / 2 - popupHeight / 2;
        const infoPanelRect = elements.infoPanel.getBoundingClientRect();
        const popupBottomLimit = elements.infoPanel.dataset.empty === "false"
            ? Math.min(window.innerHeight - margin, infoPanelRect.top - 10)
            : window.innerHeight - margin;
        const maxTop = Math.max(margin, popupBottomLimit - popupHeight);
        top = Math.max(margin, Math.min(top, maxTop));
        elements.tacticalPopup.style.left = `${left}px`;
        elements.tacticalPopup.style.top = `${top}px`;
    }

    elements.infoAbilityButton?.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (isComputerTurn(gameState.currentTurn)) return;
        activateTacticalAbility(Number(elements.infoAbilityButton.dataset.unitId));
    });

    elements.tacticalPopupButton?.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (isComputerTurn(gameState.currentTurn)) return;
        const unitId = Number(elements.tacticalPopupButton.dataset.unitId);
        if (gameState.units.find(unit => unit.id === unitId)?.pieceId === "projectq") activateProjectQQu(unitId);
        else activateTacticalAbility(unitId);
    });

    elements.infoProjectQQuButton?.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (isComputerTurn(gameState.currentTurn)) return;
        activateProjectQQu(Number(elements.infoProjectQQuButton.dataset.unitId));
    });

    elements.infoProjectQXuButton?.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (isComputerTurn(gameState.currentTurn)) return;
        activateProjectQXu(Number(elements.infoProjectQXuButton.dataset.unitId));
    });

    elements.tacticalPopupSecondaryButton?.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        if (isComputerTurn(gameState.currentTurn)) return;
        activateProjectQXu(Number(elements.tacticalPopupSecondaryButton.dataset.unitId));
    });

    elements.tacticalPopupClose?.addEventListener("click", event => {
        event.preventDefault();
        hideTacticalPopup();
    });

    elements.tacticalPopup?.addEventListener("contextmenu", event => event.preventDefault());

    document.addEventListener("pointerdown", event => {
        if (!elements.tacticalPopup || elements.tacticalPopup.hidden) return;
        if (elements.tacticalPopup.contains(event.target)) return;
        if (event.button === 2) return; // Let the next contextmenu event choose its new target.
        hideTacticalPopup();
    });

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") hideTacticalPopup();
    });

    // ---------- Opening barrier ----------
    function renderOpeningBarrier() {
        const existing = elements.board.querySelector(".opening-barrier");
        if (!gameState.openingBarrierActive) {
            existing?.remove();
            return null;
        }
        if (existing) return existing;

        const barrier = document.createElement("div");
        barrier.className = "opening-barrier";
        barrier.setAttribute("role", "img");
        barrier.setAttribute("aria-label", "Opening barrier active: movement and attacks cannot cross the center line");

        const rail = document.createElement("span");
        rail.className = "opening-barrier-rail";
        rail.setAttribute("aria-hidden", "true");
        barrier.appendChild(rail);

        for (let index = 0; index < 9; index += 1) {
            const node = document.createElement("span");
            node.className = `opening-barrier-node${index === 4 ? " opening-barrier-node-core" : ""}`;
            node.style.left = `${(index / 8) * 100}%`;
            node.setAttribute("aria-hidden", "true");
            barrier.appendChild(node);
        }

        const label = document.createElement("span");
        label.className = "opening-barrier-label";
        label.textContent = "OPENING SEAL";
        label.setAttribute("aria-hidden", "true");
        barrier.appendChild(label);

        elements.board.appendChild(barrier);
        return barrier;
    }

    function animateOpeningBarrierImpact() {
        const barrier = elements.board.querySelector(".opening-barrier:not(.is-collapsing)");
        if (!barrier) return;
        barrier.classList.remove("is-impacted");
        void barrier.offsetWidth;
        barrier.classList.add("is-impacted");
        window.setTimeout(() => barrier.classList.remove("is-impacted"), 620);
    }

    function deactivateOpeningBarrier() {
        if (!gameState.openingBarrierActive) return false;
        gameState.openingBarrierActive = false;

        const barrier = elements.board.querySelector(".opening-barrier");
        if (barrier) {
            barrier.classList.add("is-collapsing");
            window.setTimeout(() => barrier.remove(), 920);
        }

        updateBoardHighlights();
        updateTurnUI();
        setBoardHint("THE OPENING SEAL HAS COLLAPSED. Eight red-violet GLITCH BARRIERS now appear between squares; they block movement and attacks across their edges. Each barrier independently relocates after its own random 1-4 completed turns. C. Miner can be summoned while you own at least one movable unit.");
        window.dispatchEvent(new CustomEvent("nullfield:openingbarrierremoved", {
            detail: { reason: "first-five-piece-refresh", cycle: window.NULLFIELD_DRAFT?.getState?.().cycle ?? 2 }
        }));
        return true;
    }

    window.addEventListener("nullfield:draftrefresh", deactivateOpeningBarrier);
    window.addEventListener("nullfield:mapbarrierchanged", event => {
        updateBoardHighlights();
        if (gameState.phase === "PLAY" && !gameState.cheatEnabled) {
            const cycle = Number.isInteger(event.detail?.cycle) ? event.detail.cycle : null;
            const movedCount = Array.isArray(event.detail?.movedBarrierIds)
                ? event.detail.movedBarrierIds.length
                : 0;
            if (event.detail?.reason === "independent-barrier-relocation") {
                setBoardHint(`${movedCount} MAP BARRIER${movedCount === 1 ? "" : "S"} RECONFIGURED. The remaining barriers keep their current positions; each wall follows its own random 1-4 turn timer.`);
            } else {
                setBoardHint(`MAP BARRIERS RECONFIGURED${cycle ? ` · CYCLE ${cycle}` : ""}. Eight red-violet glitch walls now block movement and attacks across their edges. Each wall relocates independently after a random 1-4 completed turns.`);
            }
        }
    });

    // ---------- Board creation and rendering ----------
    function createBoard() {
        elements.board.replaceChildren();
        boardSquares.length = 0;
        boardSquareByPosition.clear();
        unitImageById.clear();
        unitSquareById.clear();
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
                boardSquares.push(square);
                boardSquareByPosition.set(squareIndex(row, col), square);
                fragment.appendChild(square);
            }
        }
        elements.board.appendChild(fragment);
        window.NULLFIELD_FIELD_EFFECTS?.decorateBoard?.(elements.board);
        renderOpeningBarrier();
        window.NULLFIELD_MAP_BARRIER?.render?.(elements.board);
        renderUnits();
        updateBoardSize();
    }

    function renderUnits(animation = null) {
        const activeIds = new Set(gameState.units.map(unit => unit.id));
        const clearUnitSquare = (square, forceEmpty = false) => {
            if (!square) return;
            square.classList.remove("occupied", "selected-unit", "hardcore-armed", "killust-armed");
            if (forceEmpty || !square.querySelector(".board-piece-image")) {
                square.setAttribute("aria-label", `${square.dataset.coordinate}, empty square`);
            }
        };

        // Remove only captured units; keep every surviving image node alive.
        for (const [unitId, image] of unitImageById) {
            if (activeIds.has(unitId)) continue;
            image.remove();
            clearUnitSquare(unitSquareById.get(unitId));
            unitImageById.delete(unitId);
            unitSquareById.delete(unitId);
        }

        const hitUnitIds = new Set(animation?.hitUnitIds || []);
        const chromeMACHitUnitIds = new Set(animation?.chromeMACHitUnitIds || []);

        for (const unit of gameState.units) {
            const square = getBoardSquare(unit.row, unit.col);
            if (!square) continue;

            const previousSquare = unitSquareById.get(unit.id);
            if (previousSquare && previousSquare !== square) clearUnitSquare(previousSquare, true);

            let image = unitImageById.get(unit.id);
            if (!image) {
                image = imageElement(unit.image, `${unit.team} ${unit.name}`, "board-piece-image");
                unitImageById.set(unit.id, image);
            }
            if (image.parentElement !== square) square.appendChild(image);

            // Blackout shades are created when the anomaly starts. Units
            // summoned afterwards are appended later and would otherwise
            // render above that shade. Keep the shade last among normal
            // square children so every existing/new piece is dimmed equally;
            // higher-z-index move/attack markers remain visible above it.
            if (isBlackoutActive()) {
                const blackoutShade = square.querySelector(":scope > .nf-blackout-shade");
                if (blackoutShade && blackoutShade.nextSibling !== null) {
                    square.appendChild(blackoutShade);
                }
            }

            unitSquareById.set(unit.id, square);

            square.classList.add("occupied");
            square.setAttribute("aria-label", `${unit.coordinate}, ${unit.team} ${unit.name}`);
            square.classList.toggle("selected-unit", unit.id === gameState.selectedUnitId);
            square.classList.toggle("hardcore-armed", unit.pieceId === "raes" && Boolean(unit.hardcoreArmed));
            square.classList.toggle("killust-armed", unit.pieceId === "kilikal" && Boolean(unit.killustActive));

            if (animation?.unitId === unit.id) {
                if (animation.type === "summon") {
                    image.classList.add("unit-summon-in");
                    image.addEventListener("animationend", () => image.classList.remove("unit-summon-in"), { once: true });
                } else if (animation.type === "hardcore" && typeof image.animate === "function") {
                    image.animate([
                        { transform: "scale(.72)", filter: "brightness(1) drop-shadow(0 0 0 rgba(181,126,255,0))", offset: 0 },
                        { transform: "scale(1.18)", filter: "brightness(1.9) drop-shadow(0 0 13px rgba(188,126,255,.98))", offset: .48 },
                        { transform: "scale(.96)", filter: "brightness(1.45) drop-shadow(0 0 9px rgba(188,126,255,.85))", offset: .72 },
                        { transform: "scale(1)", filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
                    ], { duration: 680, easing: "cubic-bezier(.18,.82,.25,1)" });
                } else if (animation.type === "killust" && typeof image.animate === "function") {
                    image.animate([
                        { transform: "scale(.76)", filter: "brightness(1) drop-shadow(0 0 0 rgba(255,55,82,0))", offset: 0 },
                        { transform: "scale(1.22)", filter: "brightness(2) drop-shadow(0 0 18px rgba(255,45,76,.98))", offset: .34 },
                        { transform: "scale(.96)", filter: "brightness(1.55) drop-shadow(0 0 12px rgba(255,55,82,.82))", offset: .68 },
                        { transform: "scale(1)", filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
                    ], { duration: 650, easing: "cubic-bezier(.18,.82,.25,1)" });
                } else if (animation.type === "solvern" && typeof image.animate === "function") {
                    image.animate([
                        { transform: "scale(.72)", filter: "brightness(1) drop-shadow(0 0 0 rgba(190,143,255,0))", offset: 0 },
                        { transform: "scale(1.24)", filter: "brightness(2.1) drop-shadow(0 0 20px rgba(190,143,255,.98))", offset: .42 },
                        { transform: "scale(.94)", filter: "brightness(1.55) drop-shadow(0 0 12px rgba(190,143,255,.82))", offset: .72 },
                        { transform: "scale(1)", filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
                    ], { duration: 720, easing: "cubic-bezier(.18,.82,.25,1)" });
                } else if (animation.type === "fipler-hypershot" && typeof image.animate === "function") {
                    image.animate([
                        { transform: "scale(1) rotate(0deg)", filter: "brightness(1) drop-shadow(0 0 0 rgba(185,125,255,0))", offset: 0 },
                        { transform: "scale(.86) rotate(-3deg)", filter: "brightness(1.9) drop-shadow(0 0 18px rgba(206,171,255,.98))", offset: .22 },
                        { transform: "scale(1.13) rotate(1deg)", filter: "brightness(2.15) drop-shadow(0 0 22px rgba(224,207,255,1))", offset: .48 },
                        { transform: "scale(.98) rotate(0deg)", filter: "brightness(1.4) drop-shadow(0 0 10px rgba(185,125,255,.76))", offset: .74 },
                        { transform: "scale(1) rotate(0deg)", filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
                    ], { duration: 440, easing: "cubic-bezier(.12,.82,.2,1)" });
                } else if ((animation.type === "move" || animation.type === "projectq-xu") && typeof image.animate === "function") {
                    if (unit.pieceId === "projectq" && animation.type === "projectq-xu") {
                        image.animate([
                            { transform: "scale(.58) rotate(0deg)", opacity: .28, filter: "brightness(1.7) drop-shadow(0 0 8px rgba(193,150,255,.8))" },
                            { transform: "scale(.08) rotate(90deg)", opacity: 0, offset: .42, filter: "brightness(2.4) drop-shadow(0 0 18px rgba(207,174,255,1))" },
                            { transform: "scale(.12) rotate(180deg)", opacity: 0, offset: .58 },
                            { transform: "scale(1.18) rotate(360deg)", opacity: 1, offset: .83, filter: "brightness(1.8) drop-shadow(0 0 16px rgba(193,150,255,.96))" },
                            { transform: "scale(1) rotate(360deg)", opacity: 1, filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
                        ], { duration: animation.duration || 620, easing: "cubic-bezier(.12,.82,.2,1)" });
                    }
                    if (unit.pieceId === "lumin") {
                        image.classList.add("lumin-move-glow");
                        image.addEventListener("animationend", () => image.classList.remove("lumin-move-glow"), { once: true });
                    }
                    const fromSquare = getBoardSquare(animation.fromRow, animation.fromCol);
                    const fromRect = animation.fromRect || fromSquare?.getBoundingClientRect();
                    const toRect = image.getBoundingClientRect();
                    if (fromRect && toRect && animation.type !== "projectq-xu") {
                        const dx = fromRect.left - toRect.left;
                        const dy = fromRect.top - toRect.top;
                        if (unit.pieceId === "projectq") {
                            image.animate([
                                { transform: `translate(${dx}px, ${dy}px) scale(.68) rotate(-18deg)`, opacity: .32, filter: "brightness(1.65) drop-shadow(0 0 12px rgba(194,151,255,.88))" },
                                { transform: `translate(${dx * .1}px, ${dy * .1}px) scale(1.12) rotate(7deg)`, opacity: 1, offset: .72, filter: "brightness(1.8) drop-shadow(0 0 14px rgba(206,174,255,.98))" },
                                { transform: "translate(0, 0) scale(1) rotate(0deg)", opacity: 1, filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
                            ], { duration: animation.duration || 310, easing: "cubic-bezier(.12,.86,.2,1)" });
                        } else if (unit.pieceId === "alipadra") {
                            // Low launch, short airborne arc, and dusty landing.
                            const colTravel = unit.col - animation.fromCol;
                            const lean = Math.max(-9, Math.min(9, colTravel * 3));
                            image.animate([
                                {
                                    transform: `translate(${dx}px, ${dy}px) translateY(2px) scale(.74,.82) rotate(${-lean}deg)`,
                                    opacity: .34,
                                    filter: "sepia(.18) brightness(1.22) drop-shadow(0 0 7px rgba(219,164,91,.5))"
                                },
                                {
                                    transform: `translate(${dx * .57}px, ${dy * .57 - 17}px) scale(1.08,1.13) rotate(${lean * .45}deg)`,
                                    opacity: 1,
                                    offset: .5,
                                    filter: "sepia(.12) brightness(1.18) drop-shadow(0 7px 5px rgba(106,69,35,.28))"
                                },
                                {
                                    transform: `translate(${dx * .07}px, ${dy * .07}px) scale(1.13,.91) rotate(${lean * .2}deg)`,
                                    opacity: 1,
                                    offset: .82,
                                    filter: "brightness(1.18) drop-shadow(0 0 9px rgba(231,183,105,.58))"
                                },
                                {
                                    transform: "translate(0, 0) scale(1) rotate(0deg)",
                                    opacity: 1,
                                    filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))"
                                }
                            ], { duration: animation.duration || 430, easing: "cubic-bezier(.16,.78,.2,1)" });
                        } else if (unit.pieceId === "fipler") {
                            image.animate([
                                { transform: `translate(${dx}px, ${dy}px) scale(.74) skew(-8deg, 6deg)`, opacity: .34, filter: "brightness(1.55) drop-shadow(0 0 10px rgba(196,151,255,.72))" },
                                { transform: `translate(${dx * .12}px, ${dy * .12}px) scale(1.12) skew(2deg, -1deg)`, opacity: 1, offset: .72, filter: "brightness(1.7) drop-shadow(0 0 13px rgba(219,192,255,.92))" },
                                { transform: "translate(0, 0) scale(1) skew(0, 0)", opacity: 1, filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
                            ], {
                                duration: animation.duration || 215,
                                easing: "cubic-bezier(.12,.86,.2,1)"
                            });
                        } else if (unit.pieceId === "chromemac") {
                            image.animate([
                                { transform: `translate(${dx}px, ${dy}px) scale(.62) rotate(-9deg)`, opacity: .24, filter: "brightness(1.45) saturate(1.5) hue-rotate(0deg) drop-shadow(0 0 12px rgba(255,92,188,.84))" },
                                { transform: `translate(${dx * .52}px, ${dy * .52 - 22}px) scale(1.2) rotate(5deg)`, opacity: 1, offset: .46, filter: "brightness(1.9) saturate(1.8) hue-rotate(120deg) drop-shadow(0 0 19px rgba(91,238,255,.98))" },
                                { transform: `translate(${dx * .12}px, ${dy * .12}px) scale(1.1) rotate(-2deg)`, opacity: 1, offset: .78, filter: "brightness(1.65) saturate(1.7) hue-rotate(250deg) drop-shadow(0 0 15px rgba(255,222,91,.92))" },
                                { transform: "translate(0, 0) scale(1) rotate(0deg)", opacity: 1, filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
                            ], {
                                duration: animation.duration || 430,
                                easing: "cubic-bezier(.12,.82,.18,1)"
                            });
                        } else {
                            image.animate([
                                { transform: `translate(${dx}px, ${dy}px) scale(.86)`, opacity: .68 },
                                { transform: "translate(0, 0) scale(1.06)", opacity: 1, offset: .78 },
                                { transform: "translate(0, 0) scale(1)", opacity: 1 }
                            ], {
                                duration: animation.duration || 290,
                                easing: "cubic-bezier(.2,.75,.25,1)"
                            });
                        }
                    }
                } else if (animation.type === "hit") {
                    animateUnitHit(image);
                }
            }

            if (chromeMACHitUnitIds.has(unit.id)) animateChromeMACHit(image);
            else if (hitUnitIds.has(unit.id)) animateUnitHit(image);
        }
        updateBoardHighlights();
        refreshUnitInfo();
    }

    function animateUnitHit(image) {
        if (!image || typeof image.animate !== "function") return;
        image.animate([
            { transform: "translateX(0) scale(1)", filter: "brightness(1) drop-shadow(0 0 0 rgba(255,67,91,0))" },
            { transform: "translateX(-5px) rotate(-4deg) scale(.92)", filter: "brightness(2.05) drop-shadow(0 0 9px rgba(255,67,91,.95))", offset: .34 },
            { transform: "translateX(4px) rotate(3deg) scale(1.04)", filter: "brightness(1.55) drop-shadow(0 0 6px rgba(255,67,91,.72))", offset: .66 },
            { transform: "translateX(0) scale(1)", filter: "brightness(1) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
        ], { duration: 370, easing: "cubic-bezier(.2,.75,.25,1)" });
    }

    function animateChromeMACHit(image) {
        if (!image || typeof image.animate !== "function") return;
        image.animate([
            { transform: "translateX(0) scale(1)", filter: "brightness(1) saturate(1) hue-rotate(0deg) drop-shadow(0 0 0 rgba(255,255,255,0))" },
            { transform: "translateX(-5px) rotate(-5deg) scale(.91)", filter: "brightness(1.95) saturate(1.8) hue-rotate(110deg) drop-shadow(0 0 12px rgba(92,232,255,.98))", offset: .32 },
            { transform: "translateX(4px) rotate(4deg) scale(1.06)", filter: "brightness(1.8) saturate(1.8) hue-rotate(245deg) drop-shadow(0 0 11px rgba(255,93,195,.92))", offset: .68 },
            { transform: "translateX(0) scale(1)", filter: "brightness(1) saturate(1) hue-rotate(0deg) drop-shadow(0 1px 1px rgba(0,0,0,.28))" }
        ], { duration: 430, easing: "cubic-bezier(.16,.78,.2,1)" });
    }

    // ---------- Piece-specific square effects ----------
    function addTimedSquareEffect(square, className, fallbackDuration = 700) {
        if (!square) return null;
        const effect = document.createElement("div");
        effect.className = className;
        effect.setAttribute("aria-hidden", "true");
        square.appendChild(effect);

        const cleanup = () => {
            if (effect.isConnected) effect.remove();
        };
        effect.addEventListener("animationend", cleanup, { once: true });
        window.setTimeout(cleanup, fallbackDuration);
        return effect;
    }

    function animateProjectQMoveTrail(fromSquare, toSquare) {
        if (!fromSquare || !toSquare) return;
        const original = fromSquare.querySelector(".board-piece-image");
        if (original) {
            const ghost = original.cloneNode(true);
            ghost.className = "projectq-move-afterimage";
            ghost.removeAttribute("alt");
            ghost.setAttribute("aria-hidden", "true");
            ghost.draggable = false;
            fromSquare.appendChild(ghost);
            window.setTimeout(() => { if (ghost.isConnected) ghost.remove(); }, 390);
        }
        createPieceScreenBeam(fromSquare, toSquare, "projectq-move-ribbon", 260);
        addTimedSquareEffect(fromSquare, "projectq-move-departure", 390);
        addTimedSquareEffect(toSquare, "projectq-move-arrival", 470);
    }

    // A successful capture already showed the attack beam and impact. Only add
    // a quiet landing cue here; do not draw a second beam over the attack.
    function animateProjectQCaptureLanding(fromSquare, toSquare) {
        if (!fromSquare || !toSquare) return;
        const original = fromSquare.querySelector(".board-piece-image");
        if (original) {
            const ghost = original.cloneNode(true);
            ghost.className = "projectq-move-afterimage projectq-capture-afterimage";
            ghost.removeAttribute("alt");
            ghost.setAttribute("aria-hidden", "true");
            ghost.draggable = false;
            fromSquare.appendChild(ghost);
            window.setTimeout(() => { if (ghost.isConnected) ghost.remove(); }, 330);
        }
        addTimedSquareEffect(toSquare, "projectq-move-arrival", 420);
    }

    function animateProjectQAttack(fromSquare, toSquare) {
        if (!fromSquare || !toSquare) return;
        createPieceScreenBeam(fromSquare, toSquare, "projectq-attack-beam", 235);
        addTimedSquareEffect(fromSquare, "projectq-attack-launch", 310);
        addTimedSquareEffect(toSquare, "projectq-attack-impact", 490);
    }

    function animateProjectQQu(sourceSquare, targetSquare) {
        if (!targetSquare) return;
        if (sourceSquare) {
            addTimedSquareEffect(sourceSquare, "projectq-qu-charge", 660);
            createPieceScreenBeam(sourceSquare, targetSquare, "projectq-qu-beam", 450);
        }
        const targetImage = targetSquare.querySelector(".board-piece-image");
        if (targetImage) {
            const rect = targetImage.getBoundingClientRect();
            const ghost = targetImage.cloneNode(true);
            ghost.className = "projectq-qu-ghost";
            ghost.removeAttribute("alt");
            ghost.setAttribute("aria-hidden", "true");
            ghost.style.left = `${rect.left}px`;
            ghost.style.top = `${rect.top}px`;
            ghost.style.width = `${rect.width}px`;
            ghost.style.height = `${rect.height}px`;
            document.body.appendChild(ghost);
            ghost.addEventListener("animationend", () => ghost.remove(), { once: true });
            window.setTimeout(() => { if (ghost.isConnected) ghost.remove(); }, 700);
        }
        addTimedSquareEffect(targetSquare, "projectq-qu-erase", 700);
        for (let index = 0; index < 8; index += 1) {
            const spark = document.createElement("span");
            spark.className = "projectq-qu-spark";
            const angle = index * Math.PI / 4;
            spark.style.setProperty("--spark-x", `${Math.cos(angle) * 34}px`);
            spark.style.setProperty("--spark-y", `${Math.sin(angle) * 34}px`);
            spark.style.animationDelay = `${index * 16}ms`;
            targetSquare.appendChild(spark);
            window.setTimeout(() => { if (spark.isConnected) spark.remove(); }, 620);
        }
    }

    function animateProjectQXu(fromSquare, toSquare) {
        if (!fromSquare || !toSquare) return;
        // XU is a fold/teleport, not a projectile: paired portals are clearer
        // than a long beam crossing the entire board.
        addTimedSquareEffect(fromSquare, "projectq-xu-gate projectq-xu-gate-origin", 690);
        addTimedSquareEffect(toSquare, "projectq-xu-gate projectq-xu-gate-destination", 690);
    }

    function animateOertAfterimage(square) {
        const original = square?.querySelector(".board-piece-image");
        if (!original) return;

        const afterimage = original.cloneNode(true);
        afterimage.className = "oert-afterimage";
        afterimage.removeAttribute("alt");
        afterimage.setAttribute("aria-hidden", "true");
        afterimage.draggable = false;
        square.appendChild(afterimage);

        const cleanup = () => {
            if (afterimage.isConnected) afterimage.remove();
        };
        afterimage.addEventListener("animationend", cleanup, { once: true });
        window.setTimeout(cleanup, 360);
    }

    function animateOertAttackFlash(square) {
        addTimedSquareEffect(square, "oert-attack-flash", 460);
    }

    // Oert is a low-rank utility piece: compact, restrained mechanical pulses.
    function animateOertMoveImpact(square) {
        addTimedSquareEffect(square, "oert-step-pulse", 390);
    }

    function animateRaesHeavyLanding(square) {
        addTimedSquareEffect(square, "raes-heavy-landing", 680);
    }

    function animateRaesHeavyHit(square) {
        addTimedSquareEffect(square, "raes-heavy-hit", 720);
    }

    function animateRaesHardcoreCharge(square) {
        addTimedSquareEffect(square, "raes-hardcore-charge", 760);
    }

    function animateRaesHardcoreDetonation(square) {
        addTimedSquareEffect(square, "raes-hardcore-core", 820);
    }

    function animateRaesMoveFlash(square) {
        addTimedSquareEffect(square, "raes-move-flash", 620);
    }

    function animateRaesAttackFlash(square) {
        addTimedSquareEffect(square, "raes-attack-flash", 620);
    }

    function animateRaesHardcoreFlash(square) {
        addTimedSquareEffect(square, "raes-hardcore-flash", 560);
    }

    function animatePifeRAimReticle(square) {
        addTimedSquareEffect(square, "pifer-aim-reticle", 640);
    }

    // PifeR is a diagonal long-range piece: crystalline guidance, not a rifle shot.
    function animatePifeRMoveTrail(fromSquare, toSquare) {
        createPieceScreenBeam(fromSquare, toSquare, "pifer-prism-dash", 250);
        addTimedSquareEffect(toSquare, "pifer-prism-arrival", 460);
    }

    function animatePifeRShot(fromSquare, toSquare) {
        createPieceScreenBeam(fromSquare, toSquare, "pifer-prism-shot", 330);
        addTimedSquareEffect(toSquare, "pifer-prism-impact", 600);
    }

    // Kilikal: stylized crimson streaks flow around the piece after it moves.
    function animateKilikalMoveBlood(square) {
        addTimedSquareEffect(square, "kilikal-move-blood", 680);
    }

    // Kilikal: a sharp red burst marks the unit struck by its attack.
    function animateKilikalHitBurst(square) {
        addTimedSquareEffect(square, "kilikal-hit-burst", 620);
    }

    function animateKilikalKillustCharge(square) {
        addTimedSquareEffect(square, "kilikal-killust-charge", 780);
    }

    function animateKilikalSlash(fromSquare, toSquare) {
        createPieceScreenBeam(fromSquare, toSquare, "kilikal-crimson-slash", 240);
    }

    // Blue pulse across each square touched by Lagaxy's tactical blast.
    function animateLagaxyTacticalFlash(square) {
        addTimedSquareEffect(square, "lagaxy-tactical-flash", 620);
    }

    // A captured unit in Lagaxy's tactical blast is wrapped in a blue-violet
    // energy burst. The effect is viewport-fixed so it survives board rerenders.
    function animateLagaxyTacticalCapture(square) {
        const original = square?.querySelector(".board-piece-image");
        if (!original) return;

        const rect = original.getBoundingClientRect();
        const effect = document.createElement("div");
        effect.className = "lagaxy-tactical-capture-effect";
        effect.setAttribute("aria-hidden", "true");
        effect.style.left = `${rect.left}px`;
        effect.style.top = `${rect.top}px`;
        effect.style.width = `${rect.width}px`;
        effect.style.height = `${rect.height}px`;

        const ghost = original.cloneNode(true);
        ghost.className = "lagaxy-tactical-capture-piece";
        ghost.removeAttribute("alt");
        ghost.setAttribute("aria-hidden", "true");
        ghost.draggable = false;
        effect.appendChild(ghost);

        // Jagged energy fragments shoot out from the center as the piece fades.
        for (let index = 0; index < 8; index += 1) {
            const shard = document.createElement("span");
            shard.className = "lagaxy-tactical-capture-shard";
            shard.style.setProperty("--shard-angle", `${index * 45 + 12}deg`);
            shard.style.setProperty("--shard-delay", `${(index % 4) * 18}ms`);
            effect.appendChild(shard);
        }

        document.body.appendChild(effect);
        window.setTimeout(() => {
            if (effect.isConnected) effect.remove();
        }, 900);
    }

    // Lagaxy leaves a luminous silhouette behind whenever it moves.
    function animateLagaxyAfterimage(square) {
        const original = square?.querySelector(".board-piece-image");
        if (!original) return;

        const afterimage = original.cloneNode(true);
        afterimage.className = "lagaxy-afterimage";
        afterimage.removeAttribute("alt");
        afterimage.setAttribute("aria-hidden", "true");
        afterimage.draggable = false;
        square.appendChild(afterimage);

        const cleanup = () => {
            if (afterimage.isConnected) afterimage.remove();
        };
        afterimage.addEventListener("animationend", cleanup, { once: true });
        window.setTimeout(cleanup, 520);
    }

    // Lagaxy's movement is a spatial fold: a gate opens at the departure/arrival tile.
    function animateLagaxyPortalGate(square, phase = "in") {
        const effect = addTimedSquareEffect(square, "lagaxy-portal-gate", 900);
        if (effect) effect.dataset.phase = phase;
    }

    // A fast beam travels from Lagaxy's current square to the struck unit,
    // then a bright burst marks the impact point. The board now uses real layout
    // dimensions at each zoom level, so viewport deltas map directly to board pixels.
    function animateLagaxyAttackBeam(sourceSquare, targetSquare) {
        if (!sourceSquare || !targetSquare || !elements.board) return;

        const sourceRect = sourceSquare.getBoundingClientRect();
        const targetRect = targetSquare.getBoundingClientRect();
        const boardRect = elements.board.getBoundingClientRect();
        const sourceX = sourceRect.left + sourceRect.width / 2 - boardRect.left;
        const sourceY = sourceRect.top + sourceRect.height / 2 - boardRect.top;
        const dx = targetRect.left + targetRect.width / 2 - sourceRect.left - sourceRect.width / 2;
        const dy = targetRect.top + targetRect.height / 2 - sourceRect.top - sourceRect.height / 2;
        const distance = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx) * 180 / Math.PI;

        const beam = document.createElement("div");
        beam.className = "lagaxy-light-beam";
        beam.setAttribute("aria-hidden", "true");
        beam.style.left = `${sourceX}px`;
        beam.style.top = `${sourceY}px`;
        beam.style.setProperty("--lagaxy-distance", `${distance}px`);
        beam.style.setProperty("--lagaxy-angle", `${angle}deg`);
        elements.board.appendChild(beam);

        const cleanupBeam = () => {
            if (beam.isConnected) beam.remove();
        };
        beam.addEventListener("animationend", cleanupBeam, { once: true });
        window.setTimeout(cleanupBeam, 420);

        // The short delay makes the impact feel synchronized with the beam.
        window.setTimeout(() => {
            if (targetSquare.isConnected) {
                addTimedSquareEffect(targetSquare, "lagaxy-impact-burst", 760);
            }
        }, 145);
        addTimedSquareEffect(sourceSquare, "lagaxy-source-flash", 420);
    }

    // Y: leave a short image trail on every tile crossed by its straight path.

    function animateYMoveImpact(square) {
        addTimedSquareEffect(square, "y-dash-impact", 420);
    }

    function animateYAttackCut(square) {
        addTimedSquareEffect(square, "y-diagonal-cut", 470);
    }

    function animateYPathAfterimages(fromRow, fromCol, toRow, toCol) {
        const rowDelta = toRow - fromRow;
        const colDelta = toCol - fromCol;
        const steps = Math.max(Math.abs(rowDelta), Math.abs(colDelta));
        if (steps < 1) return;

        const stepRow = rowDelta / steps;
        const stepCol = colDelta / steps;
        const sourceSquare = getBoardSquare(fromRow, fromCol);
        const original = sourceSquare?.querySelector(".board-piece-image");
        if (!original) return;

        for (let index = 0; index < steps; index += 1) {
            const row = fromRow + stepRow * index;
            const col = fromCol + stepCol * index;
            const square = getBoardSquare(row, col);
            if (!square) continue;

            const afterimage = original.cloneNode(true);
            afterimage.className = "y-afterimage";
            afterimage.removeAttribute("alt");
            afterimage.setAttribute("aria-hidden", "true");
            afterimage.draggable = false;
            afterimage.style.animationDelay = `${index * 18}ms`;
            square.appendChild(afterimage);

            const cleanup = () => {
                if (afterimage.isConnected) afterimage.remove();
            };
            afterimage.addEventListener("animationend", cleanup, { once: true });
            window.setTimeout(cleanup, 470 + index * 18);
        }
    }

    // Lumin: a bright flare bursts over an attacked unit.
    function animateLuminHitFlare(square) {
        addTimedSquareEffect(square, "lumin-hit-flare", 700);
    }

    // SOLVERN: light travels along each unobstructed segment of Lumin's row.
    function animateLuminSolvernFlare(square, delay = 0) {
        const effect = addTimedSquareEffect(square, "lumin-solvern-flare", 900 + delay);
        if (effect) effect.style.animationDelay = `${delay}ms`;
    }

    function animateLuminMoveBeam(fromSquare, toSquare) {
        createPieceScreenBeam(fromSquare, toSquare, "lumin-move-ray", 300);
        addTimedSquareEffect(toSquare, "lumin-arrival-crown", 620);
    }

    function animateLuminAttackBeam(fromSquare, toSquare) {
        createPieceScreenBeam(fromSquare, toSquare, "lumin-attack-ray", 410);
    }

    function animateLuminSolvernCore(unit) {
        const casterSquare = getBoardSquare(unit.row, unit.col);
        addTimedSquareEffect(casterSquare, "lumin-solvern-core", 950);

        for (const direction of [-1, 1]) {
            let endpoint = casterSquare;
            for (let col = unit.col + direction; col >= 0 && col < BOARD_SIZE; col += direction) {
                endpoint = getBoardSquare(unit.row, col) || endpoint;
                if (getUnitAt(unit.row, col)?.pieceId === "barrier") break;
            }
            createPieceScreenBeam(casterSquare, endpoint, "lumin-solvern-wave", 650);
        }
    }

    function animateDamageImpact(square, damage = 1) {
        if (!square || !(damage > 0)) return;

        const impact = document.createElement("div");
        impact.className = "damage-impact";
        impact.setAttribute("aria-hidden", "true");

        const number = document.createElement("span");
        number.className = "damage-impact-number";
        number.textContent = `−${damage}`;
        impact.appendChild(number);
        square.appendChild(impact);

        impact.addEventListener("animationend", () => impact.remove(), { once: true });
        // Fallback cleanup for browsers that do not run CSS animations.
        window.setTimeout(() => impact.remove(), 850);
    }

    function animateChromeMACDamageImpact(square, damage = 1) {
        if (!square || !(damage > 0)) return;

        const impact = document.createElement("div");
        impact.className = "damage-impact chromemac-damage-impact";
        impact.setAttribute("aria-hidden", "true");

        const number = document.createElement("span");
        number.className = "damage-impact-number chromemac-damage-number";
        number.textContent = `−${damage}`;
        impact.appendChild(number);
        square.appendChild(impact);

        const cleanup = () => { if (impact.isConnected) impact.remove(); };
        impact.addEventListener("animationend", cleanup, { once: true });
        window.setTimeout(cleanup, 900);
    }

    function animateBarrierBlockImpact(square, delay = 0) {
        if (!square) return;

        const spawnImpact = () => {
            if (!square.isConnected) return;
            const impact = document.createElement("span");
            impact.className = "barrier-block-impact";
            impact.setAttribute("aria-hidden", "true");

            for (let index = 0; index < 4; index += 1) {
                const spark = document.createElement("span");
                spark.className = "barrier-block-spark";
                spark.style.setProperty("--barrier-spark-angle", `${index * 90 + 45}deg`);
                impact.appendChild(spark);
            }

            square.appendChild(impact);
            const cleanup = () => { if (impact.isConnected) impact.remove(); };
            impact.addEventListener("animationend", cleanup, { once: true });
            window.setTimeout(cleanup, 650);
        };

        if (delay > 0) window.setTimeout(spawnImpact, delay);
        else spawnImpact();
    }

    function animateCMinerCoinProduction(unit) {
        if (!unit || unit.pieceId !== "cminer") return;
        const square = getBoardSquare(unit.row, unit.col);
        if (!square) return;

        const effect = document.createElement("span");
        effect.className = "cminer-coin-pop";
        effect.setAttribute("aria-hidden", "true");

        const coin = document.createElement("span");
        coin.className = "cminer-coin-disc";
        coin.textContent = "+1";
        effect.appendChild(coin);
        square.appendChild(effect);

        const cleanup = () => { if (effect.isConnected) effect.remove(); };
        effect.addEventListener("animationend", cleanup, { once: true });
        window.setTimeout(cleanup, 1050);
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

    function animateChromeMACCapturedPiece(square) {
        const original = square?.querySelector(".board-piece-image");
        if (!original) return;

        const rect = original.getBoundingClientRect();
        const ghost = original.cloneNode(true);
        ghost.className = "chromemac-capture-ghost";
        ghost.removeAttribute("alt");
        ghost.setAttribute("aria-hidden", "true");
        ghost.draggable = false;
        Object.assign(ghost.style, {
            position: "fixed",
            left: `${rect.left}px`,
            top: `${rect.top}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            margin: "0"
        });
        document.body.appendChild(ghost);

        const cleanup = () => { if (ghost.isConnected) ghost.remove(); };
        ghost.addEventListener("animationend", cleanup, { once: true });
        window.setTimeout(cleanup, 620);
    }

    function hasBarrierBetweenOnRow(unit, target) {
        if (!unit || !target || target.row !== unit.row) return false;
        const step = Math.sign(target.col - unit.col);
        if (!step) return false;

        for (let col = unit.col + step; col !== target.col; col += step) {
            if (getUnitAt(unit.row, col)?.pieceId === "barrier") return true;
        }
        return false;
    }

    function hasBarrierBetweenOnLagaxyLane(unit, target) {
        if (!unit || !target || Math.abs(target.col - unit.col) > 1) return false;
        const step = Math.sign(target.row - unit.row);
        if (!step) return false;

        // Lagaxy attacks its own column and the columns immediately beside it.
        // A Barrier in the target's attack lane blocks every square beyond it.
        for (let row = unit.row + step; row !== target.row; row += step) {
            if (getUnitAt(row, target.col)?.pieceId === "barrier") return true;
        }
        return false;
    }

    function hasBarrierBetweenOnStraightLine(unit, target) {
        if (!unit || !target) return false;
        const rowDistance = target.row - unit.row;
        const colDistance = target.col - unit.col;
        const isStraight = rowDistance === 0 || colDistance === 0 ||
            Math.abs(rowDistance) === Math.abs(colDistance);
        if (!isStraight) return false;

        const steps = Math.max(Math.abs(rowDistance), Math.abs(colDistance));
        if (steps < 2) return false;
        const rowStep = Math.sign(rowDistance);
        const colStep = Math.sign(colDistance);

        for (let step = 1; step < steps; step += 1) {
            if (getUnitAt(unit.row + rowStep * step, unit.col + colStep * step)?.pieceId === "barrier") {
                return true;
            }
        }
        return false;
    }

    function isBarrierBlockingRangedAttack(unit, target) {
        if (unit?.pieceId === "lumin") return hasBarrierBetweenOnRow(unit, target);
        if (unit?.pieceId === "lagaxy") return hasBarrierBetweenOnLagaxyLane(unit, target);
        // These units can target a fixed distant square without checking the
        // intermediate tile for ordinary units; a Barrier still blocks that shot.
        if (unit?.pieceId === "projectq" || unit?.pieceId === "alipadra") {
            return hasBarrierBetweenOnStraightLine(unit, target);
        }
        return false;
    }

    function getBarrierBlockingRangedAttack(unit, target) {
        if (!unit || !target) return null;

        if (unit.pieceId === "lumin" && target.row === unit.row) {
            const step = Math.sign(target.col - unit.col);
            for (let col = unit.col + step; step && col !== target.col; col += step) {
                const blocker = getUnitAt(unit.row, col);
                if (blocker?.pieceId === "barrier") return blocker;
            }
        }

        if (unit.pieceId === "lagaxy" && Math.abs(target.col - unit.col) <= 1) {
            const step = Math.sign(target.row - unit.row);
            for (let row = unit.row + step; step && row !== target.row; row += step) {
                const blocker = getUnitAt(row, target.col);
                if (blocker?.pieceId === "barrier") return blocker;
            }
        }

        if (unit.pieceId === "projectq" || unit.pieceId === "alipadra") {
            const rowDistance = target.row - unit.row;
            const colDistance = target.col - unit.col;
            const isStraight = rowDistance === 0 || colDistance === 0 ||
                Math.abs(rowDistance) === Math.abs(colDistance);
            if (!isStraight) return null;

            const steps = Math.max(Math.abs(rowDistance), Math.abs(colDistance));
            const rowStep = Math.sign(rowDistance);
            const colStep = Math.sign(colDistance);
            for (let step = 1; step < steps; step += 1) {
                const blocker = getUnitAt(unit.row + rowStep * step, unit.col + colStep * step);
                if (blocker?.pieceId === "barrier") return blocker;
            }
        }

        return null;
    }

    function getPieceTargets(unit, targetType, includeBarrierBlockedTargets = false) {
        if (!unit || isUnitInNullZone(unit)) return [];
        if (isBlackoutActive()) {
            return BLACKOUT_ADJACENT_DIRECTIONS
                .map(([dr, dc]) => ({ row: unit.row + dr, col: unit.col + dc }))
                .filter(pos => inBounds(pos.row, pos.col) && isSameOpeningBarrierSide(unit, pos));
        }
        const piece = getPieceById(unit.pieceId);
        const method = targetType === "attack" ? piece?.getAttackTargets : piece?.getMoveTargets;
        let targets;
        if (typeof method === "function") {
            targets = method.call(piece, unit.row, unit.col, getUnitAt, unit);
        } else {
            const offsets = targetType === "attack"
                ? (piece?.attackOffsets || unit.movementOffsets || [])
                : (piece?.movementOffsets || unit.movementOffsets || []);
            targets = offsets.map(([dr, dc]) => ({ row: unit.row + dr, col: unit.col + dc }));
        }

        return targets
            .filter(pos => inBounds(pos.row, pos.col))
            .filter(pos => isSameOpeningBarrierSide(unit, pos))
            .filter(pos => targetType !== "attack" || includeBarrierBlockedTargets || !isBarrierBlockingRangedAttack(unit, pos));
    }

    function getLegalTargets(unit) {
        if (!unit || isUnitInNullZone(unit) || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) {
            return { moves: [], attacks: [] };
        }
        const moveSet = getPieceTargets(unit, "move");
        const attackSet = getPieceTargets(unit, "attack");
        const moves = [];
        const attacks = [];
        const attackKeys = new Set(attackSet.map(pos => squareIndex(pos.row, pos.col)));
        const attackTargetKeys = new Set();

        for (const pos of moveSet) {
            const occupant = getUnitAt(pos.row, pos.col);
            if (!occupant) {
                moves.push(pos);
            } else if (occupant.team === enemyOf(unit.team) &&
                attackKeys.has(squareIndex(pos.row, pos.col))) {
                // A square in both ranges is represented by both classes and gets a split-color marker.
                const key = squareIndex(pos.row, pos.col);
                moves.push(pos);
                attacks.push(pos);
                attackTargetKeys.add(key);
            }
        }
        for (const pos of attackSet) {
            const occupant = getUnitAt(pos.row, pos.col);
            const key = squareIndex(pos.row, pos.col);
            if (occupant && occupant.team === enemyOf(unit.team) && !attackTargetKeys.has(key)) {
                attacks.push(pos);
                attackTargetKeys.add(key);
            }
        }
        return { moves, attacks };
    }

    function getHardcorePreviewTargets(unit, legalTargets) {
        if (isBlackoutActive() || !unit || unit.pieceId !== "raes" || !unit.hardcoreArmed) return [];

        const offsets = [
            [-1, -1], [-1, 0], [-1, 1],
            [0, -1],           [0, 1],
            [1, -1],  [1, 0],  [1, 1]
        ];
        const blastSquares = new Map();
        const possibleLandings = [...legalTargets.moves, ...legalTargets.attacks];

        // HARDCORE detonates after Raes lands, so preview the 8-square blast
        // around each legal landing point rather than around its starting tile.
        for (const landing of possibleLandings) {
            for (const [dr, dc] of offsets) {
                const row = landing.row + dr;
                const col = landing.col + dc;
                if (!inBounds(row, col) || !isSameOpeningBarrierSide(landing, { row, col })) continue;

                const occupant = getUnitAt(row, col);
                if (occupant && occupant.team === unit.team) continue;
                blastSquares.set(`${row},${col}`, { row, col });
            }
        }

        return [...blastSquares.values()];
    }

    function updateBoardHighlights() {
        clearChromeMACHoverStrikePreview();
        prunePendingTacticalActions();
        const selected = getSelectedUnit();
        const activeTeam = gameState.currentTurn;
        const getPendingUnit = stateKey => {
            const pendingId = getPendingUnitId(stateKey, activeTeam);
            const unit = gameState.units.find(candidate => candidate.id === pendingId && candidate.team === activeTeam) || null;
            return unit && !isUnitInNullZone(unit) ? unit : null;
        };
        const lagaxyPendingUnit = getPendingUnit("pendingLagaxyTeleportUnitId");
        const targetingLagaxy = Boolean(lagaxyPendingUnit);
        const fiplerPendingUnit = getPendingUnit("pendingFiplerShotUnitId");
        const targetingFipler = Boolean(fiplerPendingUnit);
        const projectQQuPendingUnit = getPendingUnit("pendingProjectQQuUnitId");
        const targetingProjectQQu = Boolean(projectQQuPendingUnit);
        const projectQXuPendingUnit = getPendingUnit("pendingProjectQXuUnitId");
        const targetingProjectQXu = Boolean(projectQXuPendingUnit);
        const targetingProjectQ = targetingProjectQQu || targetingProjectQXu;
        const canShowRanges = Boolean(selected &&
            selected.team === activeTeam &&
            canUseAction("move", selected.team));
        const targets = getLegalTargets(selected);
        const moveKeys = new Set(targets.moves.map(pos => `${pos.row},${pos.col}`));
        const attackKeys = new Set(targets.attacks.map(pos => `${pos.row},${pos.col}`));
        const attackPreviewKeys = new Set();

        // Show the theoretical attack-only area faintly, but don't paint an
        // empty square as an attack when it is also a valid move destination.
        // Actual enemy targets remain fully marked (and split when movable).
        if (canShowRanges) {
            for (const pos of getPieceTargets(selected, "attack")) {
                const key = `${pos.row},${pos.col}`;
                const occupant = getUnitAt(pos.row, pos.col);
                if (!occupant && !moveKeys.has(key)) attackPreviewKeys.add(key);
            }
        }

        const hardcoreKeys = new Set(getHardcorePreviewTargets(selected, targets).map(pos => `${pos.row},${pos.col}`));
        const lagaxyKeys = new Set(getLagaxyTeleportTargets(lagaxyPendingUnit).map(pos => `${pos.row},${pos.col}`));
        const fiplerKeys = new Set(getFiplerShotHighlightPositions(fiplerPendingUnit).map(pos => `${pos.row},${pos.col}`));
        const projectQQuKeys = new Set(getProjectQQuTargets(projectQQuPendingUnit).map(pos => `${pos.row},${pos.col}`));
        const projectQXuKeys = new Set(getProjectQXuTargets(projectQXuPendingUnit).map(pos => `${pos.row},${pos.col}`));
        const pending = gameState.pendingSummon;

        boardSquares.forEach(square => {
            const row = Number(square.dataset.row);
            const col = Number(square.dataset.col);
            const key = `${row},${col}`;
            const validSummonSquare = pending && canPlaceSummonAt(pending.team, row, col);
            square.classList.toggle("summon-target", Boolean(validSummonSquare));
            square.classList.toggle("move-target", !pending && moveKeys.has(key));
            square.classList.toggle("attack-target", !pending && attackKeys.has(key));
            square.classList.toggle("attack-preview", !pending && attackPreviewKeys.has(key));
            square.classList.toggle("hardcore-target", !pending && hardcoreKeys.has(key));
            square.classList.toggle("lagaxy-teleport-target", !pending && targetingLagaxy && lagaxyKeys.has(key));
            square.classList.toggle("fipler-hypershot-target", !pending && targetingFipler && fiplerKeys.has(key));
            square.classList.toggle("projectq-attack-target", !pending && selected?.pieceId === "projectq" && !targetingProjectQ && attackKeys.has(key));
            square.classList.toggle("projectq-qu-target", !pending && targetingProjectQQu && projectQQuKeys.has(key));
            square.classList.toggle("projectq-xu-target", !pending && targetingProjectQXu && projectQXuKeys.has(key));
        });
    }

    function clearChromeMACHoverStrikePreview() {
        elements.board.querySelectorAll(".chromemac-hover-strike").forEach(square => {
            square.classList.remove("chromemac-hover-strike", "chromemac-hover-strike-enemy");
        });
    }

    function showChromeMACHoverStrikePreview(landingSquare) {
        clearChromeMACHoverStrikePreview();
        const unit = getSelectedUnit();
        if (!landingSquare || !unit || unit.pieceId !== "chromemac" ||
            unit.team !== gameState.currentTurn || gameState.phase !== "PLAY" ||
            gameState.pendingSummon || !canUseAction("move", unit.team) ||
            !landingSquare.classList.contains("move-target")) return;

        const landingRow = Number(landingSquare.dataset.row);
        const landingCol = Number(landingSquare.dataset.col);
        if (!containsPosition(getLegalTargets(unit).moves, landingRow, landingCol)) return;

        for (const [dr, dc] of CHROMEMAC_ADJACENT_DIRECTIONS) {
            const row = landingRow + dr;
            const col = landingCol + dc;
            if (!inBounds(row, col) || !isSameOpeningBarrierSide({ row: landingRow, col: landingCol }, { row, col })) continue;

            const occupant = getUnitAt(row, col);
            if (occupant?.team === unit.team) continue;

            const square = getBoardSquare(row, col);
            if (!square) continue;
            square.classList.add("chromemac-hover-strike");
            if (occupant) square.classList.add("chromemac-hover-strike-enemy");
        }
    }

    elements.board.addEventListener("pointerover", event => {
        const square = event.target.closest(".board-square");
        const previousSquare = event.relatedTarget instanceof Element
            ? event.relatedTarget.closest(".board-square")
            : null;
        if (square && square !== previousSquare) showChromeMACHoverStrikePreview(square);
    });

    elements.board.addEventListener("pointerout", event => {
        const square = event.target.closest(".board-square");
        const nextSquare = event.relatedTarget instanceof Element
            ? event.relatedTarget.closest(".board-square")
            : null;
        if (square && square !== nextSquare) clearChromeMACHoverStrikePreview();
    });

    // ---------- Board sizing, wheel zoom and drag panning ----------
    function updateBoardSize() {
        const viewport = elements.boardViewport;
        if (!viewport) return;
        const baseSize = Math.max(140, Math.floor(Math.min(viewport.clientWidth, viewport.clientHeight) * 0.94));
        gameState.boardBaseSize = baseSize;
        applyBoardTransform();
    }

    function applyBoardTransform() {
        // Resize the real layout instead of scaling a pre-rasterized board layer.
        // CSS squares/effects and text are therefore painted at the requested zoom.
        const numericSize = gameState.boardBaseSize * gameState.zoom;
        const renderedSize = `${numericSize}px`;
        const visualScale = Math.max(1, gameState.zoom);
        if (elements.board.style.width !== renderedSize) elements.board.style.width = renderedSize;
        if (elements.board.style.height !== renderedSize) elements.board.style.height = renderedSize;
        elements.board.style.setProperty("--opening-barrier-height", `${Math.max(12, numericSize * 0.028)}px`);
        elements.board.style.setProperty("--opening-barrier-node-size", `${7 * visualScale}px`);
        elements.board.style.setProperty("--opening-barrier-core-size", `${15 * visualScale}px`);
        elements.board.style.setProperty("--opening-barrier-label-size", `${5 * visualScale}px`);
        elements.board.style.setProperty("--opening-barrier-label-pad-x", `${7 * visualScale}px`);
        elements.board.style.setProperty("--opening-barrier-label-pad-y", `${2 * visualScale}px`);
        elements.board.style.setProperty("--opening-barrier-rail-inset", `${3 * visualScale}px`);
        elements.board.style.setProperty("--opening-barrier-rail-step", `${25 * visualScale}px`);
        elements.board.style.setProperty("--pan-x", `${gameState.panX}px`);
        elements.board.style.setProperty("--pan-y", `${gameState.panY}px`);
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
        elements.whiteCoins.textContent = gameState.cheatEnabled ? "∞" : gameState.coins.WHITE.toLocaleString();
        elements.blackCoins.textContent = gameState.cheatEnabled ? "∞" : gameState.coins.BLACK.toLocaleString();
        elements.whiteCoins.closest(".coin-display")?.classList.toggle("coins-infinite", gameState.cheatEnabled);
        elements.blackCoins.closest(".coin-display")?.classList.toggle("coins-infinite", gameState.cheatEnabled);
        renderSummonLists();
        refreshUnitInfo();
    }

    function updateCheatUI() {
        if (elements.cheatToggleButton) {
            elements.cheatToggleButton.classList.toggle("cheat-active", gameState.cheatEnabled);
            elements.cheatToggleButton.setAttribute("aria-pressed", String(gameState.cheatEnabled));
            elements.cheatToggleButton.setAttribute(
                "aria-label",
                gameState.cheatEnabled ? "Disable cheat mode" : "Enable cheat mode"
            );
            elements.cheatToggleButton.title = gameState.cheatEnabled ? "Disable cheat mode" : "Enable cheat mode";
        }
        if (elements.cheatControls) elements.cheatControls.hidden = !gameState.cheatEnabled;
        if (elements.cheatTurnSelect) {
            elements.cheatTurnSelect.value = gameState.currentTurn;
            elements.cheatTurnSelect.disabled = gameState.phase === "GAME_OVER";
        }
        if (elements.cheatFinishSetup) {
            elements.cheatFinishSetup.hidden = !gameState.cheatEnabled || gameState.phase !== "SETUP";
            elements.cheatFinishSetup.disabled = gameState.phase !== "SETUP";
        }
        if (elements.cheatRemoveBarriersButton) {
            const mapBarrierState = window.NULLFIELD_MAP_BARRIER?.getState?.();
            const hasMapBarriers = Array.isArray(mapBarrierState?.barriers) && mapBarrierState.barriers.length > 0;
            const hasAnyBarrier = gameState.openingBarrierActive || hasMapBarriers;
            elements.cheatRemoveBarriersButton.hidden = !gameState.cheatEnabled;
            elements.cheatRemoveBarriersButton.disabled = !hasAnyBarrier || gameState.phase === "GAME_OVER";
            elements.cheatRemoveBarriersButton.title = hasAnyBarrier
                ? "Remove the opening seal and all map barriers"
                : "There are no barriers left to remove";
        }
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
        // In cheat mode coin rewards are intentionally ignored; the displayed balance stays infinite.
        if (gameState.cheatEnabled) return true;
        if (!Number.isSafeInteger(gameState.coins[team] + amount)) return false;
        gameState.coins[team] += amount;
        updateCoins();
        animateCoinChange(team);
        return true;
    }

    function spendCoins(team, amount) {
        if (!isValidTeam(team) || !Number.isSafeInteger(amount) || amount <= 0) return false;
        if (gameState.cheatEnabled) return true;
        if (gameState.coins[team] < amount) return false;
        gameState.coins[team] -= amount;
        updateCoins();
        animateCoinChange(team);
        return true;
    }

    function hasAffordablePiece(team) {
        if (gameState.cheatEnabled) return true;
        return registeredPieces.some(piece => {
            if (piece.id === "cminer" && !canSummonCMiner(team)) return false;
            const cost = Number(piece.cost);
            const allowed = piece.special || !window.NULLFIELD_DRAFT || window.NULLFIELD_DRAFT.isAllowed(team, piece.id);
            const normalPurchase = Number.isFinite(cost) && cost > 0 && gameState.coins[team] >= cost;
            return allowed && normalPurchase;
        });
    }

    function canUseAction(action, team = gameState.currentTurn) {
        if (gameState.phase !== "PLAY" || gameState.gameOver || team !== gameState.currentTurn) return false;
        if (action !== "summon" && action !== "move" && action !== "skip") return false;
        if (gameState.cheatEnabled) return action !== "skip";
        return gameState.actions.totalCount < MAX_ACTIONS_PER_TURN;
    }

    function useAction(action, team = gameState.currentTurn) {
        if (!canUseAction(action, team)) return false;
        if (action === "summon") gameState.actions.summonCount += 1;
        else if (action === "move") gameState.actions.moveCount += 1;
        else if (action === "skip") gameState.actions.passCount += 1;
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
            elements.turnActions.textContent = gameState.cheatEnabled
                ? "CHEAT MODE · PLACE ANYWHERE"
                : "INITIAL SETUP · SPEND YOUR COINS";
        } else {
            elements.currentTurn.textContent = `${gameState.currentTurn} TURN`;
            elements.turnActions.textContent = gameState.cheatEnabled
                ? "CHEAT MODE · UNLIMITED ACTIONS"
                : `ACTIONS ${gameState.actions.totalCount}/${MAX_ACTIONS_PER_TURN} · SUMMON ${gameState.actions.summonCount} · MOVE ${gameState.actions.moveCount}`;
        }
        elements.turnIndicator.classList.toggle("black-turn", gameState.currentTurn === "BLACK");
        elements.turnIndicator.classList.toggle("game-over", gameState.phase === "GAME_OVER");
        renderSummonLists();
        refreshUnitInfo();
        updateCheatUI();
    }

    function advanceDeploymentIfExhausted() {
        if (gameState.phase !== "SETUP" || hasAffordablePiece(gameState.currentTurn)) return false;
        const completedTeam = gameState.currentTurn;
        gameState.pendingSummon = null;
        clearAllPendingTacticalActions();
        gameState.selectedUnitId = null;
        clearUnitInfo();
        hideTacticalPopup();
        elements.board.querySelectorAll(".selected-unit").forEach(square => square.classList.remove("selected-unit"));

        if (completedTeam === "WHITE") {
            gameState.currentTurn = "BLACK";
            setBoardHint("WHITE deployment complete. BLACK: spend your starting coins to place units.");
        } else {
            gameState.phase = "PLAY";
            gameState.currentTurn = "WHITE";
            gameState.actions.summonCount = 0;
            gameState.actions.moveCount = 0;
            gameState.actions.passCount = 0;
            gameState.actions.totalCount = 0;
            setBoardHint("Initial deployment complete. WHITE's first turn begins. The opening seal blocks crossing and attacks until BLACK completes four turns. It then collapses and eight red-violet GLITCH BARRIERS appear between squares. Each barrier may bend up to four times and independently relocates after its own random 1-4 completed turns. Each turn has 2 actions and grants 1 base coin at turn end; each owned C. Miner adds another coin. C. Miner requires at least one movable ally.");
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
        // At the start of a match one side may not have summoned anything yet.
        // Do not award a premature win until BLACK has completed its first turn.
        if (gameState.phase !== "PLAY" || gameState.cheatEnabled || !gameState.openingRoundComplete) return false;
        // C. Miner is a stationary economy unit and cannot keep a team alive.
        let whiteHasNonMiner = false;
        let blackHasNonMiner = false;
        for (const unit of gameState.units) {
            if (unit.pieceId === "cminer") continue;
            if (unit.team === "WHITE") whiteHasNonMiner = true;
            else if (unit.team === "BLACK") blackHasNonMiner = true;
            if (whiteHasNonMiner && blackHasNonMiner) return false;
        }

        const winner = !whiteHasNonMiner && !blackHasNonMiner
            ? null
            : !whiteHasNonMiner ? "BLACK" : "WHITE";
        const loser = winner ? enemyOf(winner) : null;
        gameState.phase = "GAME_OVER";
        gameState.gameOver = { winner, loser, reason: "all-mobile-units-captured" };
        gameState.pendingSummon = null;
        clearAllPendingTacticalActions();
        gameState.selectedUnitId = null;
        clearUnitInfo();
        hideTacticalPopup();
        updateBoardHighlights();
        updateTurnUI();

        const message = winner
            ? `GAME OVER — ${winner} wins. All ${loser} mobile units have been captured. C. Miner cannot prevent defeat.`
            : "GAME OVER — Draw. Neither team has a mobile unit remaining.";
        setBoardHint(message);
        window.dispatchEvent(new CustomEvent("nullfield:gameover", { detail: { ...gameState.gameOver } }));
        return true;
    }

    function endTurn() {
        // A normal turn can only end after exactly two completed actions.
        if (gameState.phase !== "PLAY" || gameState.gameOver || gameState.cheatEnabled ||
            gameState.actions.totalCount !== MAX_ACTIONS_PER_TURN) return false;
        const completedTeam = gameState.currentTurn;
        if (completedTeam === "BLACK") gameState.openingRoundComplete = true;
        // A C. Miner sealed inside NULL ZONE cannot produce its passive coin.
        const cMinerCount = gameState.units.filter(unit =>
            unit.team === completedTeam && unit.pieceId === "cminer" && !isUnitInNullZone(unit)
        ).length;
        const turnIncome = 1 + cMinerCount;
        // KILLUST remains armed across turns; only its once-per-turn activation lock resets.
        for (const unit of gameState.units) {
            if (unit.team === completedTeam) unit.killustUsedThisTurn = false;
        }
        // Base income is one coin. Each surviving C. Miner adds one more coin.
        gameState.coins[completedTeam] += turnIncome;
        updateCoins();
        animateCoinChange(completedTeam);

        gameState.currentTurn = enemyOf(completedTeam);
        gameState.actions.summonCount = 0;
        gameState.actions.moveCount = 0;
        gameState.actions.passCount = 0;
        gameState.actions.totalCount = 0;
        gameState.pendingSummon = null;
        // Armed tactical choices are saved per team and survive the turn change.
        gameState.selectedUnitId = null;
        clearUnitInfo();
        hideTacticalPopup();
        elements.board.querySelectorAll(".selected-unit").forEach(square => square.classList.remove("selected-unit"));
        updateBoardHighlights();
        gameState.units
            .filter(unit => unit.team === completedTeam && unit.pieceId === "cminer" && !isUnitInNullZone(unit))
            .forEach(animateCMinerCoinProduction);
        updateTurnUI();
        setBoardHint(`${gameState.currentTurn} turn. Take exactly 2 actions by summoning or moving/attacking. ${completedTeam} received +${turnIncome} coin${turnIncome === 1 ? "" : "s"} for completing its turn${cMinerCount ? ` (${cMinerCount} C. Miner bonus)` : ""}. Any armed tactical selection remains saved for that team's next turn.`);
        window.dispatchEvent(new CustomEvent("nullfield:turnchange", {
            detail: {
                currentTurn: gameState.currentTurn,
                incomeTeam: completedTeam,
                income: turnIncome,
                baseIncome: 1,
                cMinerCount,
                cMinerIncome: cMinerCount
            }
        }));
        if (gameState.openingRoundComplete) checkGameOver();
        return true;
    }

    function skipAction(team = gameState.currentTurn, reason = "") {
        if (!canUseAction("skip", team)) return false;
        if (gameState.pendingSummon?.team === team) {
            gameState.pendingSummon = null;
            renderSummonLists();
            updateBoardHighlights();
        }
        if (!useAction("skip", team)) return false;
        const message = reason || `${team} used the remaining action slot. Actions ${gameState.actions.totalCount}/${MAX_ACTIONS_PER_TURN}.`;
        setBoardHint(message);
        finishTurnIfReady();
        return true;
    }

    function finishAITurn(team) {
        if (!isValidTeam(team) || team !== gameState.currentTurn || gameState.phase === "GAME_OVER") return false;
        if (gameState.phase !== "PLAY") return false;
        if (gameState.cheatEnabled) return setCheatTurn(enemyOf(team));

        // A timeout may skip the AI's remaining choices before the turn ends.
        let completed = false;
        while (gameState.currentTurn === team && gameState.actions.totalCount < MAX_ACTIONS_PER_TURN) {
            if (!skipAction(team, "AI reached its turn time limit; the remaining action slot was skipped.")) break;
            completed = true;
        }
        return completed || gameState.currentTurn !== team;
    }

    function finishTurnIfReady() {
        if (gameState.cheatEnabled) return false;
        if (gameState.phase === "PLAY" && gameState.actions.totalCount === MAX_ACTIONS_PER_TURN) {
            return endTurn();
        }
        return false;
    }

    // ---------- Summoning ----------
    function renderSummonLists(force = false) {
        const draftState = window.NULLFIELD_DRAFT?.getState?.() || null;
        const key = [
            gameState.phase,
            gameState.currentTurn,
            gameState.cheatEnabled ? 1 : 0,
            gameState.actions.totalCount,
            gameState.coins.WHITE,
            gameState.coins.BLACK,
            gameState.pendingSummon?.team || "",
            gameState.pendingSummon?.pieceId || "",
            hasMovableAlly("WHITE") ? 1 : 0,
            hasMovableAlly("BLACK") ? 1 : 0,
            draftState?.cycle || 0,
            (draftState?.pools?.WHITE || []).join(","),
            (draftState?.pools?.BLACK || []).join(",")
        ].join("|");
        if (!force && key === summonListRenderKey) return;
        summonListRenderKey = key;
        renderSummonList("WHITE", elements.whitePieceList, false);
        renderSummonList("BLACK", elements.blackPieceList, false);
        renderSummonList("WHITE", elements.whiteSpecialPieceList, true);
        renderSummonList("BLACK", elements.blackSpecialPieceList, true);
    }

    function renderSummonList(team, container, specialOnly = false) {
        if (!container) return;
        const fragment = document.createDocumentFragment();
        const allPieces = registeredPieces.filter(piece => Boolean(piece.special) === specialOnly);
        if (!allPieces.length) {
            const empty = document.createElement("div");
            empty.className = "empty-piece-list";
            empty.textContent = specialOnly ? "NO SPECIAL UNITS" : "NO UNITS REGISTERED";
            fragment.appendChild(empty);
            container.replaceChildren(fragment);
            return;
        }

        const draftState = !specialOnly ? window.NULLFIELD_DRAFT?.getState?.() : null;
        const poolOrder = Array.isArray(draftState?.pools?.[team]) ? draftState.pools[team] : [];
        const draftPieces = poolOrder.map(id => pieceById.get(id)).filter(piece => piece && Boolean(piece.special) === specialOnly);
        const draftIds = new Set(draftPieces.map(piece => piece.id));
        const otherPieces = allPieces.filter(piece => !draftIds.has(piece.id));

        const appendGroupLabel = text => {
            const label = document.createElement("div");
            label.className = "summon-group-label";
            label.textContent = text;
            fragment.appendChild(label);
        };

        const appendPiece = piece => {
            const active = gameState.pendingSummon?.pieceId === piece.id && gameState.pendingSummon?.team === team;
            const draftAllowed = gameState.cheatEnabled || piece.special || !window.NULLFIELD_DRAFT || window.NULLFIELD_DRAFT.isAllowed(team, piece.id);
            const minerUnavailable = piece.id === "cminer" && !canSummonCMiner(team);
            const affordable = gameState.cheatEnabled || gameState.coins[team] >= piece.cost;
            const unaffordable = draftAllowed && !affordable && !gameState.cheatEnabled;
            const canSummon = team === gameState.currentTurn && canUseAction("summon", team) &&
                affordable && draftAllowed && !minerUnavailable;
            const statusClass = !draftAllowed ? " draft-locked" : minerUnavailable
                ? " draft-locked" : unaffordable ? " draft-unaffordable" : canSummon ? " draft-affordable" : "";
            const button = document.createElement("button");
            button.type = "button";
            button.className = `${specialOnly ? "summon-button special-summon-button" : "summon-button"}${active ? " selected" : ""}${statusClass}`;
            button.setAttribute("aria-disabled", String(!canSummon));
            button.disabled = !canSummon;
            button.dataset.pieceId = piece.id;
            button.dataset.team = team;
            button.setAttribute("aria-pressed", String(active));
            if (minerUnavailable) button.title = "C. Miner requires at least one movable allied unit.";
            else if (!draftAllowed) button.title = "Not in this team's current five-unit draft.";
            else if (unaffordable) button.title = `Need ${Number(piece.cost) - gameState.coins[team]} more coin(s) to summon.`;

            const image = imageElement(piece.images?.[team], `${team} ${piece.name}`, "summon-piece-image");
            const info = document.createElement("span");
            info.className = "summon-piece-info";
            const name = document.createElement("strong");
            name.textContent = piece.name;
            const cost = document.createElement("small");
            cost.textContent = unaffordable
                ? `COST ${Number(piece.cost)} · NEED ${Number(piece.cost) - gameState.coins[team]} MORE`
                : `COST ${Number(piece.cost)}`;
            info.append(name, cost);
            const action = document.createElement("span");
            action.className = "summon-action";
            action.textContent = active
                ? "SELECTED"
                : minerUnavailable
                    ? "NEED A MOVABLE ALLY"
                    : !draftAllowed
                        ? "NOT IN DRAFT"
                        : unaffordable
                            ? "NOT ENOUGH COINS"
                            : gameState.phase === "SETUP" ? "DEPLOY" : "SUMMON";
            button.append(image, info, action);
            button.addEventListener("click", () => {
                if (!isComputerTurn(gameState.currentTurn)) beginSummon(piece.id, team);
            });
            fragment.appendChild(button);
        };

        if (gameState.cheatEnabled) {
            appendGroupLabel(specialOnly ? "CHEAT MODE · ALL SPECIAL UNITS UNLOCKED" : "CHEAT MODE · ALL UNITS UNLOCKED");
            allPieces.forEach(appendPiece);
        } else if (specialOnly || !poolOrder.length) {
            allPieces.forEach(appendPiece);
        } else {
            if (draftPieces.length) {
                appendGroupLabel(`CURRENT DRAFT · ${draftPieces.length} UNITS`);
                draftPieces.forEach(appendPiece);
            }
            if (otherPieces.length) {
                appendGroupLabel("OTHER UNITS · NOT IN CURRENT DRAFT");
                otherPieces.forEach(appendPiece);
            }
            if (!draftPieces.length && !otherPieces.length) allPieces.forEach(appendPiece);
        }
        container.replaceChildren(fragment);
    }

    function beginSummon(pieceId, team) {
        const piece = getPieceById(pieceId);
        if (!piece || !isValidTeam(team)) return;
        if (piece.id === "cminer" && !canSummonCMiner(team)) {
            setBoardHint(`${team} needs at least one movable allied unit before summoning C. Miner.`);
            return false;
        }
        if (!gameState.cheatEnabled && !piece.special && window.NULLFIELD_DRAFT && !window.NULLFIELD_DRAFT.isAllowed(team, pieceId)) {
            setBoardHint(`${piece.name} is not in ${team}'s current draft.`);
            return false;
        }
        updateBoardHighlights();
        showPiecePreview(piece, team);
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
        if (!gameState.cheatEnabled && gameState.coins[team] < piece.cost) {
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
        renderSummonLists();
        updateBoardHighlights();
        setBoardHint(gameState.cheatEnabled
            ? `${team}: ${piece.name} selected. Cheat mode allows placement anywhere on the board.`
            : `${team}: ${piece.name} selected. Place it within your first 7 rows from your side.`);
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
            setBoardHint("That square is occupied. Choose an empty highlighted square.");
            return false;
        }
        if (!isDeploymentSquare(pending.team, row, col)) {
            setBoardHint(`${pending.team} units can only be placed within the first 7 rows from their side unless CHEAT is enabled.`);
            return false;
        }
        const piece = getPieceById(pending.pieceId);
        if (!piece || (!gameState.cheatEnabled && !piece.special && window.NULLFIELD_DRAFT && !window.NULLFIELD_DRAFT.isAllowed(pending.team, piece.id))) return false;
        if (piece.id === "cminer" && !canSummonCMiner(pending.team)) {
            gameState.pendingSummon = null;
            renderSummonLists();
            updateBoardHighlights();
            setBoardHint(`${pending.team} needs at least one movable allied unit before summoning C. Miner.`);
            return false;
        }
        if (!gameState.cheatEnabled && gameState.coins[pending.team] < piece.cost) return false;
        if (!spendCoins(pending.team, piece.cost)) return false;
        if (!useAction("summon", pending.team)) {
            if (!gameState.cheatEnabled) gameState.coins[pending.team] += piece.cost;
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
        if (isBlackoutActive()) syncBlackoutUnitStats(unit, true);
        gameState.units.push(unit);
        invalidateUnitPositionIndex();

        // Keep repeat-summon mode only while the same piece remains affordable.
        // Otherwise release placement mode so the next action can be a move,
        // regardless of whether some cheaper unit (such as Barrier) is affordable.
        if (!gameState.cheatEnabled && gameState.coins[pending.team] < piece.cost) {
            gameState.pendingSummon = null;
        }

        // Keep the SUMMON PALETTE selection active after placement only when
        // another copy can still be afforded. Otherwise movement must be selectable.
        gameState.selectedUnitId = null;
        renderUnits({ type: "summon", unitId: unit.id });
        renderSummonLists();
        setBoardHint(isInitialDeployment
            ? `${unit.team} ${unit.name} deployed at ${unit.coordinate}. ${gameState.cheatEnabled ? "Cheat mode: place as many units as you like anywhere on the board." : "Keep placing units while you have enough coins."}`
            : `${unit.team} ${unit.name} summoned at ${unit.coordinate}. Actions ${gameState.actions.totalCount}/${MAX_ACTIONS_PER_TURN}.`);
        window.dispatchEvent(new CustomEvent("nullfield:unitsummoned", { detail: { ...unit } }));

        // Normal setup/turn transitions clear pendingSummon only when this team
        // can no longer deploy, the action limit is reached, or the game ends.
        if (isInitialDeployment) advanceDeploymentIfExhausted();
        else finishTurnIfReady();

        // Restore the preview after the automatic UI refresh only while this
        // exact piece/team remains the active summon choice. This lets the next
        // empty square receive another copy with one click, without reselecting.
        const stillSelected = gameState.pendingSummon?.pieceId === pending.pieceId &&
            gameState.pendingSummon?.team === pending.team;
        if (stillSelected) {
            showPiecePreview(piece, pending.team);
            renderSummonLists();
            updateBoardHighlights();
        }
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
        } else if (gameState.phase === "SETUP") {
            setBoardHint(`${unit.team} ${unit.name} is deployed. Movement starts after both teams finish placing their pieces.`);
        } else {
            setBoardHint(`You have used all ${MAX_ACTIONS_PER_TURN} actions this turn.`);
        }
    }

    function containsPosition(list, row, col) {
        return list.some(pos => pos.row === row && pos.col === col);
    }

    function resolveHardcoreOnLanding(unit) {
        if (isBlackoutActive() || !unit?.hardcoreArmed) return null;

        // The charge is consumed by the next successful landing, even if no enemy is nearby.
        unit.hardcoreArmed = false;
        const adjacentOffsets = [
            [-1, -1], [-1, 0], [-1, 1],
            [0, -1],           [0, 1],
            [1, -1],  [1, 0],  [1, 1]
        ];
        const hitUnitIds = [];
        const affected = [];
        let fogMissCount = 0;
        let coinReward = 0;

        const landingSquare = getBoardSquare(unit.row, unit.col);
        animateRaesHardcoreDetonation(landingSquare);

        for (const [dr, dc] of adjacentOffsets) {
            const row = unit.row + dr;
            const col = unit.col + dc;
            if (!inBounds(row, col) || !isSameOpeningBarrierSide(unit, { row, col })) continue;

            const target = getUnitAt(row, col);
            if (target && target.team === unit.team) continue;

            const targetSquare = getBoardSquare(row, col);
            animateRaesHardcoreFlash(targetSquare);
            if (!target) continue;

            const before = { ...target };
            if (!doesFogAttackHit(unit, target, 1, "RAES HARDCORE")) {
                fogMissCount += 1;
                continue;
            }
            target.health = Math.max(0, (Number(target.health) || 0) - 1);
            const destroyed = target.health <= 0;

            if (target.pieceId === "barrier") animateBarrierBlockImpact(targetSquare);
            if (destroyed) {
                animateCapturedPiece(targetSquare);
                gameState.units = gameState.units.filter(candidate => candidate.id !== target.id);
                invalidateUnitPositionIndex();
                coinReward += 1;
            } else {
                if (target.pieceId !== "barrier") animateDamageImpact(targetSquare, 1);
                hitUnitIds.push(target.id);
            }

            affected.push({
                target: before,
                damage: 1,
                healthAfter: target.health,
                destroyed
            });
        }

        if (coinReward > 0) addCoins(unit.team, coinReward);

        const names = affected.map(item => `${item.target.name} (${item.target.coordinate})`);
        const message = affected.length
            ? `HARDCORE dealt 1 damage to ${names.join(" and ")}${coinReward ? `; +${coinReward} coin${coinReward === 1 ? "" : "s"} for capture${coinReward === 1 ? "" : "s"}` : ""}.${fogMissCount ? ` Fog deflected ${fogMissCount} attack${fogMissCount === 1 ? "" : "s"}.` : ""}`
            : fogMissCount
                ? `HARDCORE's attacks were all deflected by Fog (${fogMissCount} miss${fogMissCount === 1 ? "" : "es"}).`
                : "HARDCORE triggered, but no enemy units were in the 8 adjacent squares.";

        window.dispatchEvent(new CustomEvent("nullfield:hardcore", {
            detail: {
                unit: { ...unit },
                affected,
                missedCount: fogMissCount,
                coinReward,
                landing: { row: unit.row, col: unit.col, coordinate: unit.coordinate }
            }
        }));

        return { hitUnitIds, affected, coinReward, message };
    }

    function consumeKilikalKillust(unit) {
        if (!unit || unit.pieceId !== "kilikal" || !unit.killustActive) return false;
        // KILLUST empowers exactly one successful move or attack, then vanishes.
        unit.killustActive = false;
        const square = getBoardSquare(unit.row, unit.col);
        square?.classList.remove("killust-armed");
        updateBoardHighlights();
        showUnitInfo(unit);
        return true;
    }

    function animateChromeMACMove(fromSquare, toSquare) {
        if (!fromSquare || !toSquare) return;
        const original = fromSquare.querySelector(".board-piece-image");
        if (original) {
            const ghost = original.cloneNode(true);
            ghost.className = "chromemac-move-afterimage";
            ghost.removeAttribute("alt");
            ghost.setAttribute("aria-hidden", "true");
            ghost.draggable = false;
            fromSquare.appendChild(ghost);
            window.setTimeout(() => { if (ghost.isConnected) ghost.remove(); }, 460);
        }
        createPieceScreenBeam(fromSquare, toSquare, "chromemac-move-beam", 420);
        addTimedSquareEffect(fromSquare, "chromemac-launch-flash", 540);
        addTimedSquareEffect(toSquare, "chromemac-landing-flash", 680);
    }

    // ChromeMAC's move-triggered attack hits all eight adjacent squares around
    // the empty landing tile. This is an automatic strike, not a direct attack.
    const CHROMEMAC_ADJACENT_DIRECTIONS = [
        [-1, -1], [-1, 0], [-1, 1],
        [0, -1],            [0, 1],
        [1, -1],  [1, 0],   [1, 1]
    ];

    function resolveChromeMACLandingAttack(unit, fromCoordinate) {
        if (isBlackoutActive() || !unit || unit.pieceId !== "chromemac") return null;

        const affected = [];
        const captured = [];
        const hitUnitIds = [];
        let fogMissCount = 0;
        const damage = 2;
        const landingSquare = getBoardSquare(unit.row, unit.col);

        for (const [dr, dc] of CHROMEMAC_ADJACENT_DIRECTIONS) {
            const row = unit.row + dr;
            const col = unit.col + dc;
            if (!inBounds(row, col)) continue;

            if (!isSameOpeningBarrierSide(unit, { row, col })) continue;
            const target = getUnitAt(row, col);
            if (!target || target.team === unit.team) continue;

            const before = { ...target };
            const targetSquare = getBoardSquare(row, col);
            if (!doesFogAttackHit(unit, target, damage, "CHROMEMAC LANDING STRIKE")) {
                fogMissCount += 1;
                continue;
            }
            createPieceScreenBeam(landingSquare, targetSquare, "chromemac-strike-beam", 270 + affected.length * 24);
            target.health = Math.max(0, (Number(target.health) || 0) - damage);
            const destroyed = target.health <= 0;

            addTimedSquareEffect(targetSquare, "chromemac-strike-impact", 620);
            if (target.pieceId === "barrier") animateBarrierBlockImpact(targetSquare);
            else animateChromeMACDamageImpact(targetSquare, damage);
            if (destroyed) {
                animateChromeMACCapturedPiece(targetSquare);
                captured.push(before);
            } else {
                hitUnitIds.push(target.id);
            }

            affected.push({ target: before, damage, healthAfter: target.health, destroyed });
            window.dispatchEvent(new CustomEvent("nullfield:unitattacked", {
                detail: {
                    attacker: { ...unit },
                    target: { ...before, health: target.health },
                    damage,
                    destroyed,
                    coinReward: destroyed ? 1 : 0,
                    attackerFrom: fromCoordinate,
                    attackerTo: unit.coordinate,
                    ability: "CHROMEMAC LANDING STRIKE"
                }
            }));
        }

        if (captured.length) {
            const capturedIds = new Set(captured.map(target => target.id));
            gameState.units = gameState.units.filter(candidate => !capturedIds.has(candidate.id));
            invalidateUnitPositionIndex();
            addCoins(unit.team, captured.length);
        }

        const message = affected.length
            ? `Its landing strike dealt 2 damage to ${affected.length} enemy unit${affected.length === 1 ? "" : "s"}${captured.length ? ` and captured ${captured.length}` : ""}${captured.length ? `; +${captured.length} coin${captured.length === 1 ? "" : "s"}` : ""}.${fogMissCount ? ` Fog deflected ${fogMissCount} attack${fogMissCount === 1 ? "" : "s"}.` : ""}`
            : fogMissCount
                ? `Fog deflected all ${fogMissCount} attacks around its landing tile.`
                : "No enemy units were in the eight squares surrounding its landing tile.";

        return { affected, captured, hitUnitIds, message, missedCount: fogMissCount };
    }

    function performMoveOrAttack(unit, row, col) {
        if (!unit || isUnitInNullZone(unit) || unit.team !== gameState.currentTurn || !canUseAction("move", unit.team)) return false;
        const target = getUnitAt(row, col);
        const legal = getLegalTargets(unit);

        if (!target && containsPosition(legal.moves, row, col)) {
            if (!useAction("move", unit.team)) return false;
            const from = unit.coordinate;
            const fromRow = unit.row;
            const fromCol = unit.col;
            const fromSquare = getBoardSquare(fromRow, fromCol);
            const fromRect = fromSquare?.getBoundingClientRect();
            const moveDestinationSquare = getBoardSquare(row, col);
            if (unit.pieceId === "oert") animateOertAfterimage(fromSquare);
            if (unit.pieceId === "projectq") animateProjectQMoveTrail(fromSquare, moveDestinationSquare);
            if (unit.pieceId === "lagaxy") animateLagaxyAfterimage(fromSquare);
            if (unit.pieceId === "fipler") animateFiplerMoveTrail(fromSquare, fromRow, fromCol, row, col);
            if (unit.pieceId === "alipadra") animateAlipadraMoveTrail(fromSquare, moveDestinationSquare);
            if (unit.pieceId === "y") animateYPathAfterimages(fromRow, fromCol, row, col);
            if (unit.pieceId === "pifer") animatePifeRMoveTrail(fromSquare, moveDestinationSquare);
            if (unit.pieceId === "lumin") animateLuminMoveBeam(fromSquare, moveDestinationSquare);
            if (unit.pieceId === "chromemac") animateChromeMACMove(fromSquare, moveDestinationSquare);
            unit.row = row;
            unit.col = col;
            unit.coordinate = getCoordinate(row, col);
            invalidateUnitPositionIndex();
            const chromeMACAttack = !isBlackoutActive() && unit.pieceId === "chromemac"
                ? resolveChromeMACLandingAttack(unit, from)
                : null;
            const hardcoreResult = isBlackoutActive() ? null : resolveHardcoreOnLanding(unit);
            renderUnits({
                type: "move",
                unitId: unit.id,
                fromRow,
                fromCol,
                fromRect,
                hitUnitIds: [
                    ...(hardcoreResult?.hitUnitIds || []),
                    ...(chromeMACAttack?.hitUnitIds || [])
                ],
                chromeMACHitUnitIds: chromeMACAttack?.hitUnitIds || []
            });
            const destinationSquare = getBoardSquare(row, col);
            if (unit.pieceId === "oert") animateOertMoveImpact(destinationSquare);
            if (unit.pieceId === "y") animateYMoveImpact(destinationSquare);
            if (unit.pieceId === "alipadra") {
                animateAlipadraLanding(destinationSquare);
            } else if (unit.pieceId === "raes") {
                animateRaesMoveFlash(destinationSquare);
                animateRaesHeavyLanding(destinationSquare);
            } else if (unit.pieceId === "kilikal") {
                animateKilikalMoveBlood(destinationSquare);
            } else if (unit.pieceId === "lagaxy") {
                animateLagaxyPortalGate(destinationSquare, "in");
            } else if (unit.pieceId === "fipler") {
                addTimedSquareEffect(destinationSquare, "fipler-dash-arrival", 430);
            }
            showUnitInfo(unit);
            setBoardHint(`${unit.team} ${unit.name} moved from ${from} to ${unit.coordinate}.${hardcoreResult ? ` ${hardcoreResult.message}` : ""}${chromeMACAttack ? ` ${chromeMACAttack.message}` : ""}`);
            window.dispatchEvent(new CustomEvent("nullfield:unitmoved", {
                detail: { unit: { ...unit }, from, to: unit.coordinate, hardcore: hardcoreResult, chromeMACAttack }
            }));
            consumeKilikalKillust(unit);
            if (!checkGameOver()) finishTurnIfReady();
            return true;
        }

        if (target && target.team !== unit.team && containsPosition(legal.attacks, row, col)) {
            if (!useAction("move", unit.team)) return false;
            const damage = isBlackoutActive() ? 1 : Math.max(0, Number(unit.attack) || 0);
            const attackerFrom = unit.coordinate;
            const attackerFromRow = unit.row;
            const attackerFromCol = unit.col;
            const attackerSquare = getBoardSquare(attackerFromRow, attackerFromCol);
            const attackerFromRect = attackerSquare?.getBoundingClientRect();
            const targetSquare = getBoardSquare(row, col);
            if (!doesFogAttackHit(unit, target, damage, `${unit.name} ATTACK`)) {
                setBoardHint(`${unit.team} ${unit.name} attacked ${target.team} ${target.name}, but the strike dispersed in Fog. No damage was dealt.`);
                window.dispatchEvent(new CustomEvent("nullfield:unitattackmissed", {
                    detail: {
                        attacker: { ...unit },
                        target: { ...target },
                        attackName: `${unit.name} ATTACK`,
                        damage,
                        reason: "fog"
                    }
                }));
                if (!checkGameOver()) finishTurnIfReady();
                return true;
            }
            if (unit.pieceId === "projectq") {
                animateProjectQAttack(attackerSquare, targetSquare);
            } else if (unit.pieceId === "alipadra") {
                animateAlipadraQuickdraw(attackerSquare, targetSquare);
            } else if (unit.pieceId === "lagaxy") {
                animateLagaxyAttackBeam(attackerSquare, targetSquare);
            } else if (unit.pieceId === "fipler") {
                animateFiplerBasicShot(attackerSquare, targetSquare);
            } else if (unit.pieceId === "oert") {
                animateOertAttackFlash(attackerSquare);
                animateOertAttackFlash(targetSquare);
            } else if (unit.pieceId === "raes") {
                animateRaesAttackFlash(attackerSquare);
                animateRaesAttackFlash(targetSquare);
                animateRaesHeavyHit(targetSquare);
            } else if (unit.pieceId === "pifer") {
                animatePifeRAimReticle(targetSquare);
                animatePifeRShot(attackerSquare, targetSquare);
            } else if (unit.pieceId === "y") {
                animateYAttackCut(targetSquare);
            } else if (unit.pieceId === "kilikal") {
                animateKilikalHitBurst(targetSquare);
                animateKilikalSlash(attackerSquare, targetSquare);
            } else if (unit.pieceId === "lumin") {
                animateLuminHitFlare(targetSquare);
                animateLuminAttackBeam(attackerSquare, targetSquare);
            }
            const targetSnapshotBefore = { ...target };
            const lagaxyCanAdvanceOnCapture = unit.pieceId === "lagaxy" &&
                containsPosition(getPieceTargets(unit, "move"), row, col);
            const fiplerCanAdvanceOnCapture = unit.pieceId === "fipler" &&
                containsPosition(getPieceTargets(unit, "move"), row, col);

            target.health -= damage;
            const wasDestroyed = target.health <= 0;
            const targetSnapshot = { ...target };
            const hitBarrier = target.pieceId === "barrier";
            if (hitBarrier) animateBarrierBlockImpact(targetSquare);

            if (wasDestroyed) {
                // Captures normally advance the attacker. Lagaxy only stays put
                // when the target was reached by its long-range column attack.
                if (unit.pieceId === "alipadra") animateAlipadraCapturedPiece(targetSquare);
                else animateCapturedPiece(targetSquare);
                gameState.units = gameState.units.filter(candidate => candidate.id !== target.id);
                invalidateUnitPositionIndex();
                gameState.selectedUnitId = unit.id;
                addCoins(unit.team, 1);

                const rangedCaptureHoldsPosition =
                    (unit.pieceId === "lagaxy" && !lagaxyCanAdvanceOnCapture) ||
                    (unit.pieceId === "fipler" && !fiplerCanAdvanceOnCapture);
                if (rangedCaptureHoldsPosition) {
                    // A ranged capture outside the movement range removes the target without advancing the attacker.
                    renderUnits({ type: "hit", unitId: unit.id });
                    if (unit.pieceId === "fipler") animateFiplerWeaponRecoil(attackerSquare);
                } else {
                    if (unit.pieceId === "oert") animateOertAfterimage(attackerSquare);
                    if (unit.pieceId === "alipadra") animateAlipadraMoveTrail(attackerSquare, targetSquare, false);
                    if (unit.pieceId === "projectq") {
                        const projectQDestination = getBoardSquare(row, col);
                        animateProjectQCaptureLanding(attackerSquare, projectQDestination);
                    }
                    if (unit.pieceId === "lagaxy") animateLagaxyAfterimage(attackerSquare);
                    if (unit.pieceId === "fipler") animateFiplerMoveTrail(attackerSquare, attackerFromRow, attackerFromCol, row, col);
                    if (unit.pieceId === "y") animateYPathAfterimages(attackerFromRow, attackerFromCol, row, col);
                    if (unit.pieceId === "pifer") {
                        const piferDestination = getBoardSquare(row, col);
                        animatePifeRMoveTrail(attackerSquare, piferDestination);
                    }
                    if (unit.pieceId === "lumin") {
                        const luminDestination = getBoardSquare(row, col);
                        animateLuminMoveBeam(attackerSquare, luminDestination);
                    }
                    unit.row = row;
                    unit.col = col;
                    unit.coordinate = getCoordinate(row, col);
                    invalidateUnitPositionIndex();
                    const hardcoreResult = isBlackoutActive() ? null : resolveHardcoreOnLanding(unit);
                    renderUnits({
                        type: "move",
                        unitId: unit.id,
                        fromRow: attackerFromRow,
                        fromCol: attackerFromCol,
                        fromRect: attackerFromRect,
                        duration: 330,
                        hitUnitIds: hardcoreResult?.hitUnitIds || []
                    });
                    if (unit.pieceId === "oert") animateOertMoveImpact(targetSquare);
                    if (unit.pieceId === "y") animateYMoveImpact(targetSquare);
                    if (unit.pieceId === "alipadra") {
                        animateAlipadraLanding(targetSquare);
                    } else if (unit.pieceId === "raes") {
                        animateRaesMoveFlash(targetSquare);
                        animateRaesHeavyLanding(targetSquare);
                    } else if (unit.pieceId === "kilikal") animateKilikalMoveBlood(targetSquare);
                    else if (unit.pieceId === "lagaxy") animateLagaxyPortalGate(targetSquare, "in");
                    else if (unit.pieceId === "fipler") addTimedSquareEffect(targetSquare, "fipler-dash-arrival", 430);
                    if (unit.pieceId === "fipler") {
                        // Let the short diagonal dash finish before the rifle recoil.
                        window.setTimeout(() => animateFiplerWeaponRecoil(targetSquare), 230);
                    }
                    targetSnapshot.hardcore = hardcoreResult;
                }
                showUnitInfo(unit);
            } else {
                if (!hitBarrier) {
                    if (unit.pieceId === "alipadra") animateAlipadraImpact(targetSquare, damage);
                    else animateDamageImpact(targetSquare, damage);
                }
                renderUnits({ type: "hit", unitId: target.id });
                if (unit.pieceId === "fipler") animateFiplerWeaponRecoil(attackerSquare);
            }

            const hardcoreMessage = wasDestroyed && targetSnapshot.hardcore
                ? ` ${targetSnapshot.hardcore.message}`
                : "";
            const captureMessage = wasDestroyed
                ? (unit.pieceId === "lagaxy" && !lagaxyCanAdvanceOnCapture)
                    ? " — ranged unit captured, Lagaxy held position, +1 coin"
                    : (unit.pieceId === "fipler" && !fiplerCanAdvanceOnCapture)
                        ? " — ranged unit captured, Fipler held position, +1 coin"
                        : ` — unit captured, attacker advanced to ${unit.coordinate}, +1 coin`
                : ` — ${target.health} HP left`;
            setBoardHint(`${unit.team} ${unit.name} attacked ${target.team} ${target.name} at ${target.coordinate} for ${damage} damage${captureMessage}.${hardcoreMessage}`);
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

            consumeKilikalKillust(unit);
            if (!checkGameOver()) finishTurnIfReady();
            return true;
        }
        return false;
    }

    elements.board.addEventListener("click", event => {
        if (isComputerTurn(gameState.currentTurn)) return;
        hideTacticalPopup();
        if (suppressNextClick || gameState.phase === "GAME_OVER") return;
        const square = event.target.closest(".board-square");
        if (!square || !elements.board.contains(square)) return;
        const row = Number(square.dataset.row);
        const col = Number(square.dataset.col);
        const coordinate = square.dataset.coordinate;

        if (gameState.pendingSummon) {
            const occupiedUnit = getUnitAt(row, col);
            if (occupiedUnit) {
                // A pending repeat-summon must not trap the player in placement
                // mode: clicking an existing unit cancels placement and selects it.
                gameState.pendingSummon = null;
                renderSummonLists();
                updateBoardHighlights();
                selectUnit(occupiedUnit);
                showUnitInfo(occupiedUnit);
                return;
            }
            performSummon(row, col);
            return;
        }

        const pendingLagaxy = gameState.units.find(unit =>
            unit.id === getPendingUnitId("pendingLagaxyTeleportUnitId", gameState.currentTurn) &&
            unit.team === gameState.currentTurn
        );
        if (pendingLagaxy && containsPosition(getLagaxyTeleportTargets(pendingLagaxy), row, col)) {
            performLagaxyTeleport(pendingLagaxy, row, col);
            return;
        }

        const pendingFipler = gameState.units.find(unit =>
            unit.id === getPendingUnitId("pendingFiplerShotUnitId", gameState.currentTurn) &&
            unit.team === gameState.currentTurn
        );
        if (pendingFipler && containsPosition(getFiplerShotHighlightPositions(pendingFipler), row, col)) {
            performFiplerHyperShot(pendingFipler, row, col);
            return;
        }

        const pendingProjectQQu = gameState.units.find(unit =>
            unit.id === getPendingUnitId("pendingProjectQQuUnitId", gameState.currentTurn) &&
            unit.team === gameState.currentTurn
        );
        if (pendingProjectQQu && containsPosition(getProjectQQuTargets(pendingProjectQQu), row, col)) {
            performProjectQQu(pendingProjectQQu, row, col);
            return;
        }

        const pendingProjectQXu = gameState.units.find(unit =>
            unit.id === getPendingUnitId("pendingProjectQXuUnitId", gameState.currentTurn) &&
            unit.team === gameState.currentTurn
        );
        if (pendingProjectQXu && containsPosition(getProjectQXuTargets(pendingProjectQXu), row, col)) {
            performProjectQXu(pendingProjectQXu, row, col);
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
            showUnitInfo(clickedUnit);
            if (clickedUnit.team === gameState.currentTurn || !selected) {
                selectUnit(clickedUnit);
            } else if (selected.team === gameState.currentTurn && clickedUnit.team !== selected.team) {
                const pathBlocker = getBarrierOnPath(selected, clickedUnit);
                if (pathBlocker) {
                    animateBarrierPathImpact(selected, clickedUnit);
                    setBoardHint(describeBarrierBlock(pathBlocker, "attack"));
                    return;
                }
                const rawAttackTargets = getPieceTargets(selected, "attack", true);
                const blockingBarrier = containsPosition(rawAttackTargets, row, col)
                    ? getBarrierBlockingRangedAttack(selected, clickedUnit)
                    : null;
                if (blockingBarrier) {
                    const barrierSquare = getBoardSquare(blockingBarrier.row, blockingBarrier.col);
                    animateBarrierBlockImpact(barrierSquare);
                    setBoardHint(`${selected.name}'s attack was stopped by Barrier at ${blockingBarrier.coordinate}. No action was spent.`);
                } else {
                    setBoardHint(`${clickedUnit.name} is outside ${selected.name}'s attack range. Choose a red or split-color square.`);
                }
            } else {
                selectUnit(clickedUnit);
            }
        } else if (selected) {
            const pathBlocker = getBarrierOnPath(selected, { row, col });
            if (pathBlocker) {
                animateBarrierPathImpact(selected, { row, col });
                setBoardHint(describeBarrierBlock(pathBlocker, "movement"));
                return;
            }
            // Keep the current unit selected when an empty, non-target square is
            // clicked. Selection changes only when the player chooses another
            // unit, starts a new summon, changes the active team, or restarts.
            showUnitInfo(selected);
            setBoardHint(`${coordinate} is not a valid destination. ${selected.team} ${selected.name} remains selected at ${selected.coordinate}.`);
        } else {
            clearUnitInfo();
            setBoardHint(`${coordinate} is empty.`);
        }

        window.dispatchEvent(new CustomEvent("nullfield:squareclick", { detail: { row, col, coordinate } }));
    });

    elements.board.addEventListener("contextmenu", event => {
        const square = event.target.closest(".board-square");
        if (!square || !elements.board.contains(square)) return;
        event.preventDefault();

        const unit = getUnitAt(Number(square.dataset.row), Number(square.dataset.col));
        if (!unit) {
            hideTacticalPopup();
            return;
        }

        showUnitInfo(unit);
        showTacticalPopup(unit, square);
    });

    // ---------- Cheat mode controls ----------
    function clearTurnSelection() {
        gameState.pendingSummon = null;
        gameState.selectedUnitId = null;
        clearUnitInfo();
        hideTacticalPopup();
        elements.board.querySelectorAll(".selected-unit").forEach(square => square.classList.remove("selected-unit"));
    }

    function finishInitialSetup() {
        if (!gameState.cheatEnabled || gameState.phase !== "SETUP") return false;
        clearTurnSelection();
        gameState.phase = "PLAY";
        gameState.actions.summonCount = 0;
        gameState.actions.moveCount = 0;
        gameState.actions.passCount = 0;
        gameState.actions.totalCount = 0;
        updateBoardHighlights();
        updateTurnUI();
        setBoardHint(`Initial setup completed manually. ${gameState.currentTurn} turn begins. Cheat mode allows unlimited actions and manual turn selection.`);
        window.dispatchEvent(new CustomEvent("nullfield:deploymentchange", {
            detail: { completedTeam: null, phase: gameState.phase, currentTurn: gameState.currentTurn, manual: true }
        }));
        checkGameOver();
        return true;
    }

    function setCheatTurn(team) {
        if (!gameState.cheatEnabled || !isValidTeam(team) || gameState.phase === "GAME_OVER") return false;
        if (team === gameState.currentTurn) return true;
        const completedTeam = gameState.currentTurn;
        for (const unit of gameState.units) {
            if (unit.team === completedTeam) unit.killustUsedThisTurn = false;
        }
        gameState.currentTurn = team;
        gameState.actions.summonCount = 0;
        gameState.actions.moveCount = 0;
        gameState.actions.passCount = 0;
        gameState.actions.totalCount = 0;
        clearTurnSelection();
        updateBoardHighlights();
        updateTurnUI();
        setBoardHint(`Cheat mode: ${team} is now the active ${gameState.phase === "SETUP" ? "deployment" : "turn"}. Select either team whenever you want.`);
        window.dispatchEvent(new CustomEvent("nullfield:turnchange", {
            detail: { currentTurn: team, previousTurn: completedTeam, incomeTeam: null, income: 0, manual: true }
        }));
        return true;
    }

    function toggleCheatMode() {
        if (gameState.phase === "GAME_OVER") {
            setBoardHint("The game is over. Restart to begin another game before changing cheat mode.");
            return false;
        }
        gameState.cheatEnabled = !gameState.cheatEnabled;
        // Cheat mode no longer controls barriers. They remain visible and block
        // movement until the separate CLEAR WALLS control is used.
        window.NULLFIELD_MAP_BARRIER?.setEnabled?.(true);
        window.dispatchEvent(new CustomEvent("nullfield:cheatchange", { detail: { enabled: gameState.cheatEnabled } }));
        renderOpeningBarrier();
        clearTurnSelection();
        gameState.actions.summonCount = 0;
        gameState.actions.moveCount = 0;
        gameState.actions.passCount = 0;
        gameState.actions.totalCount = 0;
        updateCoins();
        updateBoardHighlights();
        updateTurnUI();
        if (gameState.cheatEnabled) {
            setBoardHint("CHEAT MODE ON: all regular and special units are unlocked, both teams have infinite coins and unlimited actions, and manual turn selection is enabled. Barriers remain active until you press CLEAR WALLS.");
        } else {
            setBoardHint("CHEAT MODE OFF: normal coin costs and the fixed two-action turn rule are restored. Any remaining barriers stay in place.");
            if (gameState.phase === "PLAY") checkGameOver();
        }
        return true;
    }

    function removeAllBarriersWithCheat() {
        if (!gameState.cheatEnabled || gameState.phase === "GAME_OVER") return false;

        const mapBarrierState = window.NULLFIELD_MAP_BARRIER?.getState?.();
        const hasMapBarriers = Array.isArray(mapBarrierState?.barriers) && mapBarrierState.barriers.length > 0;
        const hadOpeningBarrier = gameState.openingBarrierActive;
        if (!hasMapBarriers && !hadOpeningBarrier) {
            updateCheatUI();
            setBoardHint("THERE ARE NO BARRIERS LEFT TO REMOVE.");
            return false;
        }

        if (hadOpeningBarrier) {
            gameState.openingBarrierActive = false;
            const openingBarrier = elements.board.querySelector(".opening-barrier");
            if (openingBarrier) {
                openingBarrier.classList.add("is-collapsing");
                window.setTimeout(() => openingBarrier.remove(), 920);
            }
        }

        window.NULLFIELD_MAP_BARRIER?.clearAll?.();
        updateBoardHighlights();
        updateTurnUI();
        updateCheatUI();
        setBoardHint("ALL BARRIERS REMOVED. The field is now completely open for the rest of this match.");
        window.dispatchEvent(new CustomEvent("nullfield:openingbarrierremoved", {
            detail: { reason: "manual-cheat-clear", cycle: window.NULLFIELD_DRAFT?.getState?.().cycle ?? null }
        }));
        return true;
    }

    elements.cheatToggleButton?.addEventListener("click", toggleCheatMode);
    elements.cheatRemoveBarriersButton?.addEventListener("click", removeAllBarriersWithCheat);
    elements.cheatTurnSelect?.addEventListener("change", event => setCheatTurn(event.target.value));
    elements.cheatFinishSetup?.addEventListener("click", finishInitialSetup);
    // ---------- Restart and public API ----------
    function resetGame(confirmBeforeReset = true, resetCheat = false) {
        if (confirmBeforeReset && !window.confirm("Are you sure you want to restart the game?")) return false;
        if (resetCheat) gameState.cheatEnabled = false;
        gameState.currentTurn = "WHITE";
        gameState.phase = "PLAY";
        gameState.openingRoundComplete = false;
        gameState.openingBarrierActive = true;
        window.NULLFIELD_MAP_BARRIER?.reset?.();
        window.NULLFIELD_MAP_BARRIER?.setEnabled?.(true);
        gameState.gameOver = null;
        gameState.coins.WHITE = INITIAL_COINS;
        gameState.coins.BLACK = INITIAL_COINS;
        gameState.actions.summonCount = 0;
        gameState.actions.moveCount = 0;
        gameState.actions.passCount = 0;
        gameState.actions.totalCount = 0;
        gameState.units = [];
        invalidateUnitPositionIndex();
        gameState.nextUnitId = 1;
        gameState.pendingSummon = null;
        clearAllPendingTacticalActions();
        gameState.selectedUnitId = null;
        hideTacticalPopup();
        gameState.zoom = 1;
        gameState.panX = 0;
        gameState.panY = 0;
        clearUnitInfo();
        createBoard();
        updateCoins();
        updateTurnUI();
        setBoardHint(gameState.cheatEnabled
            ? "CHEAT MODE ON: all regular and special units are unlocked, both teams have infinite coins and unlimited actions. Barriers remain active until you press CLEAR WALLS."
            : "WHITE's first turn begins. Every turn has exactly 2 actions: summon or move/attack. Coins only limit summoning; they never delay the turn change. After BLACK completes its first turn, normal capture victory checks begin.");
        window.dispatchEvent(new CustomEvent("nullfield:reset"));
        return true;
    }

    function getAIThreatenedEnemies(unitId, row, col) {
        const unit = gameState.units.find(candidate => candidate.id === unitId);
        if (!unit || isUnitInNullZone(unit)) return [];
        if (isBlackoutActive()) {
            const origin = { ...unit, row, col };
            return BLACKOUT_ADJACENT_DIRECTIONS
                .map(([dr, dc]) => ({ row: row + dr, col: col + dc }))
                .filter(pos => inBounds(pos.row, pos.col) && isSameOpeningBarrierSide(origin, pos))
                .map(pos => getUnitAt(pos.row, pos.col))
                .filter(target => target && target.team !== unit.team)
                .map(target => ({ ...target }));
        }
        const piece = getPieceById(unit.pieceId);
        const movedUnit = { ...unit, row, col };
        const targets = typeof piece?.getAttackTargets === "function"
            ? piece.getAttackTargets(row, col, getUnitAt, movedUnit)
            : (piece?.attackOffsets || piece?.movementOffsets || []).map(([dr, dc]) => ({ row: row + dr, col: col + dc }));
        return targets
            .filter(pos => inBounds(pos.row, pos.col) && isSameOpeningBarrierSide(movedUnit, pos))
            .filter(pos => !isBarrierBlockingRangedAttack(movedUnit, pos))
            .map(pos => getUnitAt(pos.row, pos.col))
            .filter(target => target && target.team !== unit.team);
    }

    function getAISummonOptions(team) {
        if (!isValidTeam(team) || team !== gameState.currentTurn || !canUseAction("summon", team)) return [];
        return getAIPieceCatalog(team).filter(piece =>
            (piece.id !== "cminer" || canSummonCMiner(team)) &&
            (gameState.cheatEnabled || gameState.coins[team] >= piece.cost)
        );
    }

    // The AI also needs to know which units it could save toward, even when
    // their price is currently out of reach. This is separate from the legal,
    // immediately affordable summon list above.
    function getAIPieceCatalog(team) {
        if (!isValidTeam(team)) return [];
        return registeredPieces
            .filter(piece => piece.special || !window.NULLFIELD_DRAFT || window.NULLFIELD_DRAFT.isAllowed(team, piece.id))
            .map(piece => ({
                id: piece.id,
                name: piece.name,
                cost: Number(piece.cost),
                health: Number(piece.health) || 1,
                attack: Number(piece.attack) || 0,
                movement: Number(piece.movement) || 0,
                range: Number(piece.range) || 0,
                special: Boolean(piece.special)
            }));
    }

    function getAISummonSquares(team) {
        if (!isValidTeam(team) || team !== gameState.currentTurn || !canUseAction("summon", team)) return [];
        const squares = [];
        for (let row = 0; row < BOARD_SIZE; row += 1) {
            for (let col = 0; col < BOARD_SIZE; col += 1) {
                // Summons are restricted to the team's home seven rows during
                // both deployment and normal play. Keep AI choices identical
                // to the squares accepted by performSummon().
                if (!getUnitAt(row, col) && isDeploymentSquare(team, row, col)) {
                    squares.push({ row, col });
                }
            }
        }
        return squares;
    }

    function getAITacticalOptions(team) {
        if (isBlackoutActive() || team !== gameState.currentTurn || gameState.phase !== "PLAY" || !canUseAction("move", team)) return [];
        const enemies = gameState.units.filter(unit => unit.team !== team);
        const options = [];
        const availableCoins = gameState.cheatEnabled ? Infinity : gameState.coins[team];
        const valueDamage = (target, damage) => {
            const health = Math.max(1, Number(target.health) || 1);
            const dealt = Math.min(health, Math.max(0, damage));
            const removed = dealt >= health;
            return dealt * 1.15 + (removed ? Math.max(2, Number(target.cost) || 2) * 0.85 + 2.5 : 0);
        };

        for (const unit of gameState.units.filter(candidate => candidate.team === team)) {
            if (isUnitInNullZone(unit)) continue;
            if (unit.pieceId === "lumin" && availableCoins >= 8) {
                const targets = enemies.filter(enemy => enemy.row === unit.row && !hasBarrierBetweenOnRow(unit, enemy));
                const value = targets.reduce((sum, target) => sum + valueDamage(target, 2), 0) - 2.2;
                if (targets.length && value > 0) options.push({ unitId: unit.id, ability: "solvern", cost: 8, value });
            }

            if (unit.pieceId === "chromemac" && availableCoins >= 8) {
                const targets = getChromeMACEnfuseTargets(unit);
                const value = targets.reduce((sum, target) => sum + valueDamage(target, 4), 0) - 2.8;
                if (targets.length && value > 0) options.push({ unitId: unit.id, ability: "enfuse", cost: 8, value });
            }

            if (unit.pieceId === "projectq") {
                if (availableCoins >= 13) {
                    const targets = gameState.units
                        .filter(candidate => candidate.team === enemyOf(team))
                        .filter(candidate => isSameOpeningBarrierSide(unit, candidate))
                        .filter(candidate => {
                            const dr = candidate.row - unit.row;
                            const dc = candidate.col - unit.col;
                            return dr * dr + dc * dc <= 25;
                        });
                    targets.forEach(target => options.push({
                        unitId: unit.id,
                        ability: "qu",
                        row: target.row,
                        col: target.col,
                        targetId: target.id,
                        cost: 13,
                        value: Math.max(2, Number(target.cost) || 2) * 0.9 + Math.max(1, Number(target.health) || 1) * 0.35 + 5
                    }));
                }

                if (availableCoins >= 3) {
                    getProjectQXuTargets(unit).forEach(pos => {
                        const threats = gameState.units
                            .filter(enemy => enemy.team !== team)
                            .filter(enemy => getPieceTargets(enemy, "attack").some(target => target.row === pos.row && target.col === pos.col));
                        const incoming = threats.reduce((sum, enemy) => sum + Math.max(0, Number(enemy.attack) || 0), 0);
                        const currentThreats = gameState.units
                            .filter(enemy => enemy.team !== team)
                            .filter(enemy => getPieceTargets(enemy, "attack").some(target => target.row === unit.row && target.col === unit.col));
                        const currentIncoming = currentThreats.reduce((sum, enemy) => sum + Math.max(0, Number(enemy.attack) || 0), 0);
                        const distanceToCenter = Math.abs(pos.row - 9.5) + Math.abs(pos.col - 9.5);
                        const currentCenterDistance = Math.abs(unit.row - 9.5) + Math.abs(unit.col - 9.5);
                        const value = (currentIncoming - incoming) * 1.7 +
                            (currentIncoming >= unit.health && incoming < unit.health ? 7 : 0) +
                            (currentCenterDistance - distanceToCenter) * 0.08 - 1.3;
                        if (value > 1.2) options.push({ unitId: unit.id, ability: "xu", row: pos.row, col: pos.col, cost: 3, value });
                    });
                }
            }

            if (unit.pieceId === "lagaxy" && availableCoins >= 12) {
                getLagaxyTeleportTargets(unit).forEach(pos => {
                    const targets = enemies.filter(enemy =>
                        Math.max(Math.abs(enemy.row - pos.row), Math.abs(enemy.col - pos.col)) <= 1 &&
                        isSameOpeningBarrierSide(pos, enemy)
                    );
                    const value = targets.reduce((sum, target) => sum + valueDamage(target, 6), 0) - 2.5;
                    if (targets.length && value > 0) options.push({ unitId: unit.id, ability: "teleport", row: pos.row, col: pos.col, cost: 12, value });
                });
            }

            if (unit.pieceId === "fipler" && availableCoins >= 7) {
                getFiplerAvailableDirections(unit).forEach(([dr, dc]) => {
                    const targets = getFiplerShotTargets(unit, dr, dc);
                    const ray = getFiplerShotRay(unit, dr, dc);
                    const endpoint = ray[ray.length - 1];
                    const value = targets.reduce((sum, target) => sum + valueDamage(target, 4), 0) - 1.8;
                    if (targets.length && endpoint && value > 0) options.push({ unitId: unit.id, ability: "hypershot", row: endpoint.row, col: endpoint.col, cost: 7, value });
                });
            }

            if (unit.pieceId === "raes" && !unit.hardcoreArmed && availableCoins >= 3) {
                const legal = getLegalTargets(unit);
                const landingValues = legal.moves.map(pos => {
                    const targets = enemies.filter(enemy =>
                        Math.max(Math.abs(enemy.row - pos.row), Math.abs(enemy.col - pos.col)) <= 1 &&
                        isSameOpeningBarrierSide(pos, enemy)
                    );
                    return targets.reduce((sum, target) => sum + valueDamage(target, 1), 0);
                });
                const value = Math.max(0, ...landingValues) - 1.0;
                if (value > 1.2) options.push({ unitId: unit.id, ability: "hardcore", cost: 3, value });
            }

            if (unit.pieceId === "kilikal" && !unit.killustActive && !unit.killustUsedThisTurn && availableCoins >= 3) {
                const current = getLegalTargets(unit);
                const extendedUnit = { ...unit, killustActive: true };
                const extended = getLegalTargets(extendedUnit);
                const currentAttackKeys = new Set(current.attacks.map(pos => `${pos.row},${pos.col}`));
                const currentMoveKeys = new Set(current.moves.map(pos => `${pos.row},${pos.col}`));
                const newAttacks = extended.attacks.filter(pos => !currentAttackKeys.has(`${pos.row},${pos.col}`));
                const newMoves = extended.moves.filter(pos => !currentMoveKeys.has(`${pos.row},${pos.col}`));
                const attackValue = newAttacks.reduce((sum, pos) => {
                    const target = getUnitAt(pos.row, pos.col);
                    return sum + (target ? valueDamage(target, unit.attack) : 0);
                }, 0);
                const value = attackValue + Math.min(3, newMoves.length * 0.65) - 1.2;
                if ((newAttacks.length || newMoves.length) && value > 1.0) options.push({ unitId: unit.id, ability: "killust", cost: 3, value });
            }
        }
        return options;
    }

    function performAITacticalOption(option) {
        if (isBlackoutActive() || !option || !Number.isSafeInteger(option.unitId) || gameState.phase !== "PLAY") return false;
        const unit = gameState.units.find(candidate => candidate.id === option.unitId && candidate.team === gameState.currentTurn);
        if (!unit) return false;
        let activated = false;
        if (option.ability === "solvern") activated = activateSolvern(unit.id);
        else if (option.ability === "enfuse") activated = activateChromeMACEnfuse(unit.id);
        else if (option.ability === "qu") {
            activated = activateProjectQQu(unit.id);
            if (activated && gameState.currentTurn === unit.team && getPendingUnitId("pendingProjectQQuUnitId", unit.team) === unit.id) performProjectQQu(unit, option.row, option.col);
        } else if (option.ability === "xu") {
            activated = activateProjectQXu(unit.id);
            if (activated && gameState.currentTurn === unit.team && getPendingUnitId("pendingProjectQXuUnitId", unit.team) === unit.id) performProjectQXu(unit, option.row, option.col);
        } else if (option.ability === "teleport") {
            activated = activateLagaxyTeleport(unit.id);
            if (activated && gameState.currentTurn === unit.team && getPendingUnitId("pendingLagaxyTeleportUnitId", unit.team) === unit.id) performLagaxyTeleport(unit, option.row, option.col);
        } else if (option.ability === "hypershot") {
            activated = activateFiplerHyperShot(unit.id);
            if (activated && gameState.currentTurn === unit.team && getPendingUnitId("pendingFiplerShotUnitId", unit.team) === unit.id) performFiplerHyperShot(unit, option.row, option.col);
        } else if (option.ability === "hardcore") activated = activateHardcore(unit.id);
        else if (option.ability === "killust") activated = activateKillust(unit.id);
        return activated;
    }

    function resolveAIPendingAbility(team) {
        if (isBlackoutActive() || team !== gameState.currentTurn || gameState.phase !== "PLAY") return false;
        const findPending = (key, pieceId) => gameState.units.find(unit =>
            unit.team === team && unit.pieceId === pieceId && unit.id === getPendingUnitId(key, team) && !isUnitInNullZone(unit)
        );
        const tacticalTargetValue = (target, damage = 0) => {
            const health = Math.max(1, Number(target.health) || 1);
            const dealt = Math.min(health, damage);
            return dealt * 1.15 + (dealt >= health ? Math.max(2, Number(target.cost) || 2) * 0.85 + 2.5 : 0);
        };
        const threatsAt = (row, col) => gameState.units.filter(unit => unit.team !== team &&
            getPieceTargets(unit, "attack").some(target => target.row === row && target.col === col));

        const lagaxy = findPending("pendingLagaxyTeleportUnitId", "lagaxy");
        if (lagaxy) {
            const best = getLagaxyTeleportTargets(lagaxy).map(pos => {
                const targets = gameState.units.filter(enemy => enemy.team !== team &&
                    Math.max(Math.abs(enemy.row - pos.row), Math.abs(enemy.col - pos.col)) <= 1 &&
                    isSameOpeningBarrierSide(pos, enemy));
                const damageValue = targets.reduce((sum, target) => sum + tacticalTargetValue(target, 6), 0);
                const danger = threatsAt(pos.row, pos.col)
                    .reduce((sum, enemy) => sum + Math.max(0, Number(enemy.attack) || 0), 0);
                return { ...pos, score: damageValue - danger * 1.35 };
            }).sort((a, b) => b.score - a.score)[0];
            return Boolean(best && best.score > 0 && performLagaxyTeleport(lagaxy, best.row, best.col));
        }

        const fipler = findPending("pendingFiplerShotUnitId", "fipler");
        if (fipler) {
            const best = getFiplerAvailableDirections(fipler).map(([dr, dc]) => {
                const targets = getFiplerShotTargets(fipler, dr, dc);
                const ray = getFiplerShotRay(fipler, dr, dc);
                return { targets, ray, score: targets.reduce((sum, target) => sum + tacticalTargetValue(target, 4), 0) };
            }).sort((a, b) => b.score - a.score)[0];
            const endpoint = best?.ray.at(-1);
            return Boolean(best?.targets.length && endpoint && performFiplerHyperShot(fipler, endpoint.row, endpoint.col));
        }

        const projectQ = findPending("pendingProjectQQuUnitId", "projectq");
        if (projectQ) {
            const target = getProjectQQuTargets(projectQ)
                .map(pos => getUnitAt(pos.row, pos.col))
                .filter(Boolean)
                .sort((a, b) => {
                    const score = unit => (Number(unit.cost) || 2) * 1.1 + (Number(unit.attack) || 0) * 0.45 + (Number(unit.health) || 1) * 0.2;
                    return score(b) - score(a);
                })[0];
            return Boolean(target && performProjectQQu(projectQ, target.row, target.col));
        }

        const projectQXu = findPending("pendingProjectQXuUnitId", "projectq");
        if (projectQXu) {
            const target = getProjectQXuTargets(projectQXu).map(pos => {
                const danger = threatsAt(pos.row, pos.col)
                    .reduce((sum, enemy) => sum + Math.max(0, Number(enemy.attack) || 0), 0);
                const centerDistance = Math.abs(pos.row - 9.5) + Math.abs(pos.col - 9.5);
                return { ...pos, score: -danger * 2 - centerDistance * 0.04 };
            }).sort((a, b) => b.score - a.score)[0];
            return Boolean(target && performProjectQXu(projectQXu, target.row, target.col));
        }
        return false;
    }

    elements.restartButton.addEventListener("click", resetGame);

    window.NULLFIELD = {
        getState() {
            return {
                currentTurn: gameState.currentTurn,
                phase: gameState.phase,
                openingBarrierActive: gameState.openingBarrierActive,
                openingRoundComplete: gameState.openingRoundComplete,
                mapBarriers: window.NULLFIELD_MAP_BARRIER?.getState?.() || { version: 2, barriers: [], turnsUntilMove: null },
                gameOver: gameState.gameOver ? { ...gameState.gameOver } : null,
                cheatEnabled: gameState.cheatEnabled,
                coins: { ...gameState.coins },
                actions: { ...gameState.actions },
                units: gameState.units.map(unit => ({ ...unit })),
                nextUnitId: gameState.nextUnitId,
                pendingSummon: gameState.pendingSummon ? { ...gameState.pendingSummon } : null,
                pendingLagaxyTeleportUnitId: { ...gameState.pendingLagaxyTeleportUnitId },
                pendingFiplerShotUnitId: { ...gameState.pendingFiplerShotUnitId },
                pendingProjectQQuUnitId: { ...gameState.pendingProjectQQuUnitId },
                pendingProjectQXuUnitId: { ...gameState.pendingProjectQXuUnitId },
                selectedUnitId: gameState.selectedUnitId,
                zoom: gameState.zoom,
                pan: { x: gameState.panX, y: gameState.panY },
                boardTheme: document.body.dataset.boardTheme === "white" ? "white" : "dark",
                draftState: window.NULLFIELD_DRAFT?.getState?.() || null,
                aiMatch: window.NULLFIELD_AI?.getSaveState?.() || null
            };
        },
        getSaveState() {
            const snapshot = window.NULLFIELD.getState();
            snapshot.units = gameState.units.map(unit => {
                const savedUnit = { ...unit };
                if (Object.prototype.hasOwnProperty.call(unit, "__nfBlackoutOriginalAttack")) {
                    savedUnit.attack = unit.__nfBlackoutOriginalAttack;
                }
                if (Object.prototype.hasOwnProperty.call(unit, "__nfBlackoutOriginalMovement")) {
                    savedUnit.movement = unit.__nfBlackoutOriginalMovement;
                }
                if (Object.prototype.hasOwnProperty.call(unit, "__nfBlackoutOriginalRange")) {
                    savedUnit.range = unit.__nfBlackoutOriginalRange;
                }
                return savedUnit;
            });
            return snapshot;
        },
        loadState(saved) {
            if (!saved || typeof saved !== "object" ||
                !isValidTeam(saved.currentTurn) ||
                !["SETUP", "PLAY", "GAME_OVER"].includes(saved.phase) ||
                !saved.coins || !saved.actions || !Array.isArray(saved.units)) return false;

            const isNonNegativeInteger = value => Number.isSafeInteger(value) && value >= 0;
            if (!isNonNegativeInteger(saved.coins.WHITE) || !isNonNegativeInteger(saved.coins.BLACK)) return false;
            const actions = {
                summonCount: saved.actions.summonCount,
                moveCount: saved.actions.moveCount,
                passCount: Number.isSafeInteger(saved.actions.passCount) ? saved.actions.passCount : 0,
                totalCount: saved.actions.totalCount
            };
            if (!Object.values(actions).every(isNonNegativeInteger)) return false;

            const ids = new Set();
            const positions = new Set();
            const units = [];
            for (const source of saved.units) {
                if (!source || !Number.isSafeInteger(source.id) || source.id < 1 || ids.has(source.id) ||
                    !isValidTeam(source.team) || !Number.isInteger(source.row) || !Number.isInteger(source.col) ||
                    !inBounds(source.row, source.col)) return false;
                const piece = getPieceById(source.pieceId);
                if (!piece) return false;
                const position = `${source.row},${source.col}`;
                if (positions.has(position)) return false;
                ids.add(source.id);
                positions.add(position);
                const health = Number(source.health);
                if (!Number.isFinite(health) || health <= 0) return false;
                units.push({
                    ...source,
                    id: source.id,
                    pieceId: piece.id,
                    name: piece.name,
                    team: source.team,
                    row: source.row,
                    col: source.col,
                    coordinate: getCoordinate(source.row, source.col),
                    cost: piece.cost,
                    health,
                    attack: piece.attack,
                    movement: piece.movement,
                    range: piece.range,
                    description: piece.description || "No description available.",
                    image: piece.images?.[source.team] || "",
                    movementOffsets: piece.movementOffsets || []
                });
            }

            clearTurnSelection();
            gameState.currentTurn = saved.currentTurn;
            // Older versions had a separate deployment phase. Resume those saves
            // in normal play so an unaffordable summon can never block a move.
            gameState.phase = saved.phase === "SETUP" ? "PLAY" : saved.phase;
            gameState.openingRoundComplete = typeof saved.openingRoundComplete === "boolean"
                ? saved.openingRoundComplete
                : saved.phase === "PLAY" || saved.phase === "GAME_OVER";
            const savedDraftCycle = Number(saved.draftState?.cycle ?? saved.draftState?.cycles?.BLACK ?? 1);
            gameState.cheatEnabled = Boolean(saved.cheatEnabled);
            gameState.openingBarrierActive = typeof saved.openingBarrierActive === "boolean"
                ? saved.openingBarrierActive
                : savedDraftCycle <= 1;
            window.NULLFIELD_MAP_BARRIER?.loadState?.(saved.mapBarriers, {
                enabled: true,
                spawnIfMissing: !gameState.openingBarrierActive && savedDraftCycle > 1
            });
            gameState.gameOver = saved.phase === "GAME_OVER" && saved.gameOver && typeof saved.gameOver === "object"
                ? { ...saved.gameOver }
                : null;
            gameState.coins = { WHITE: saved.coins.WHITE, BLACK: saved.coins.BLACK };
            gameState.actions = actions;
            gameState.units = units;
            invalidateUnitPositionIndex();
            const requestedNextId = Number.isSafeInteger(saved.nextUnitId) ? saved.nextUnitId : 1;
            gameState.nextUnitId = Math.max(requestedNextId, ...units.map(unit => unit.id + 1), 1);
            const getSavedUnitId = (id, pieceId) => {
                if (!Number.isSafeInteger(id)) return null;
                const unit = units.find(candidate => candidate.id === id);
                return unit && (!pieceId || unit.pieceId === pieceId) ? id : null;
            };
            const pendingSummonPiece = getPieceById(saved.pendingSummon?.pieceId);
            gameState.pendingSummon = saved.phase !== "GAME_OVER" && pendingSummonPiece &&
                isValidTeam(saved.pendingSummon?.team) && saved.pendingSummon.team === saved.currentTurn &&
                (pendingSummonPiece.id !== "cminer" || canSummonCMiner(saved.pendingSummon.team))
                ? { pieceId: pendingSummonPiece.id, team: saved.pendingSummon.team }
                : null;
            const restorePendingByTeam = (savedPending, pieceId) => {
                const restored = { WHITE: null, BLACK: null };
                if (saved.phase === "GAME_OVER") return restored;
                if (savedPending && typeof savedPending === "object" && !Array.isArray(savedPending)) {
                    for (const team of ["WHITE", "BLACK"]) {
                        const id = savedPending[team];
                        if (!Number.isSafeInteger(id)) continue;
                        const unit = units.find(candidate => candidate.id === id && candidate.team === team && candidate.pieceId === pieceId);
                        if (unit) restored[team] = unit.id;
                    }
                } else if (Number.isSafeInteger(savedPending)) {
                    // Backward compatibility with saves made before pending abilities were stored per team.
                    const legacyUnit = units.find(candidate => candidate.id === savedPending && candidate.pieceId === pieceId);
                    if (legacyUnit) restored[legacyUnit.team] = legacyUnit.id;
                }
                return restored;
            };
            gameState.pendingLagaxyTeleportUnitId = restorePendingByTeam(saved.pendingLagaxyTeleportUnitId, "lagaxy");
            gameState.pendingFiplerShotUnitId = restorePendingByTeam(saved.pendingFiplerShotUnitId, "fipler");
            gameState.pendingProjectQQuUnitId = restorePendingByTeam(saved.pendingProjectQQuUnitId, "projectq");
            gameState.pendingProjectQXuUnitId = restorePendingByTeam(saved.pendingProjectQXuUnitId, "projectq");
            gameState.selectedUnitId = saved.phase === "GAME_OVER" ? null : getSavedUnitId(saved.selectedUnitId);
            gameState.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(saved.zoom) || 1));
            gameState.panX = Number.isFinite(saved.pan?.x) ? saved.pan.x : 0;
            gameState.panY = Number.isFinite(saved.pan?.y) ? saved.pan.y : 0;
            window.NULLFIELD_DRAFT?.loadState(saved.draftState);
            window.NULLFIELD_AI?.loadSaveState?.(saved.aiMatch);

            setBoardTheme(saved.boardTheme === "white" ? "white" : "dark");
            hideTacticalPopup();
            clearUnitInfo();
            createBoard();
            updateCoins();
            updateTurnUI();
            updateCheatUI();
            updateBoardHighlights();
            const selected = getSelectedUnit();
            if (selected) showUnitInfo(selected);
            setBoardHint(gameState.phase === "GAME_OVER" && gameState.gameOver?.winner
                ? `GAME OVER — ${gameState.gameOver.winner} wins. Saved game restored.`
                : gameState.cheatEnabled
                    ? `${gameState.currentTurn} ${gameState.phase === "SETUP" ? "deployment" : "turn"}. CHEAT MODE restored: all units unlocked and all barriers disabled.`
                    : `${gameState.currentTurn} ${gameState.phase === "SETUP" ? "deployment" : "turn"}. Saved game restored.`);
            window.dispatchEvent(new CustomEvent("nullfield:loaded", { detail: { phase: gameState.phase, currentTurn: gameState.currentTurn } }));
            finishTurnIfReady();
            return true;
        },
        addCoins,
        spendCoins,
        canUseAction,
        useAction,
        endTurn,
        skipAction,
        finishAITurn,
        beginSummon,
        toggleCheatMode,
        setCheatTurn,
        finishInitialSetup,
        startNewGame: () => resetGame(false, true),
        getPiece: getPieceById,
        refreshDraftUI: renderSummonLists,
        refreshTurnUI: updateTurnUI,
        getLegalTargets(unitId) {
            const unit = gameState.units.find(candidate => candidate.id === unitId);
            return unit ? getLegalTargets(unit) : { moves: [], attacks: [] };
        },
        getLegalActions(team = gameState.currentTurn) {
            if (team !== gameState.currentTurn || !canUseAction("move", team)) return [];
            const actions = [];
            for (const unit of gameState.units.filter(candidate => candidate.team === team)) {
                const targets = getLegalTargets(unit);
                targets.moves.forEach(pos => {
                    if (!getUnitAt(pos.row, pos.col)) actions.push({ type: "move", unitId: unit.id, row: pos.row, col: pos.col });
                });
                targets.attacks.forEach(pos => actions.push({ type: "attack", unitId: unit.id, row: pos.row, col: pos.col, target: { ...getUnitAt(pos.row, pos.col) } }));
            }
            return actions;
        },
        getThreateningUnits(team, row, col) {
            return gameState.units.filter(unit => unit.team !== team && getPieceTargets(unit, "attack").some(pos => pos.row === row && pos.col === col)).map(unit => ({ ...unit }));
        },
        getThreatenedEnemies: getAIThreatenedEnemies,
        getSummonOptions: getAISummonOptions,
        getSummonCatalog: getAIPieceCatalog,
        getSummonSquares: getAISummonSquares,
        performSummon,
        moveOrAttack(unitId, row, col) {
            const unit = gameState.units.find(candidate => candidate.id === unitId);
            return unit ? performMoveOrAttack(unit, row, col) : false;
        },
        getTacticalOptions: getAITacticalOptions,
        performTacticalOption: performAITacticalOption,
        resolvePendingAIAbility: resolveAIPendingAbility
    };

    window.addEventListener("nullfield:nullzonechange", event => {
        const active = Boolean(event.detail?.active);
        if (active) {
            const center = event.detail?.center;
            if (center && Number.isInteger(center.row) && Number.isInteger(center.col)) {
                const centerSquare = getBoardSquare(center.row, center.col);
                if (centerSquare) {
                    const erasure = document.createElement("span");
                    erasure.className = "nf-null-zone-erasure";
                    erasure.setAttribute("aria-hidden", "true");
                    centerSquare.appendChild(erasure);
                    window.setTimeout(() => {
                        if (erasure.isConnected) erasure.remove();
                    }, 700);
                }

                const erasedUnit = getUnitAt(center.row, center.col);
                if (erasedUnit) {
                    gameState.units = gameState.units.filter(unit => unit.id !== erasedUnit.id);
                    invalidateUnitPositionIndex();
                    clearPendingActionsForUnit(erasedUnit.id);
                    if (gameState.selectedUnitId === erasedUnit.id) {
                        gameState.selectedUnitId = null;
                        clearUnitInfo();
                    }
                    if (tacticalPopupUnitId === erasedUnit.id) hideTacticalPopup();
                    renderUnits();
                }
            }

            const selectedUnit = getSelectedUnit();
            const popupUnit = tacticalPopupUnitId === null
                ? null
                : gameState.units.find(unit => unit.id === tacticalPopupUnitId);
            if ((selectedUnit && isUnitInNullZone(selectedUnit)) ||
                (tacticalPopupUnitId !== null && (!popupUnit || isUnitInNullZone(popupUnit)))) {
                hideTacticalPopup();
            }

            updateBoardHighlights();
            updateTurnUI();
            setBoardHint(`FIELD ANOMALY · NULL ZONE — a 41-tile region has been sealed for ${event.detail?.remainingTurns ?? 5} turns. Units inside cannot move or use tactical abilities; attacks from outside can still hit them. The unit at the centre was erased.`);
            if (checkGameOver()) return;
        } else {
            updateBoardHighlights();
            updateTurnUI();
            // Do not replace the GAME OVER / reset message when the anomaly is
            // being cleaned up by those lifecycle events.
            if (!['game-over', 'match-reset'].includes(event.detail?.reason)) {
                setBoardHint("NULL ZONE collapsed. Sealed units can move and use tactical abilities again.");
            }
        }
    });

    window.addEventListener("nullfield:fogchange", event => {
        if (event.detail?.active) {
            const hitPercent = Math.round((Number(event.detail?.hitChance) || 0.35) * 100);
            setBoardHint(`FIELD ANOMALY · FOG — every attack has a ${hitPercent}% chance to hit. Missed attacks deal no damage. ${event.detail?.durationTurns ?? 8} turns remaining at activation.`);
        } else {
            setBoardHint("FOG dissipated. Attack accuracy has returned to normal.");
        }
    });

    window.addEventListener("nullfield:blackoutchange", event => {
        const active = Boolean(event.detail?.active);
        gameState.units.forEach(unit => syncBlackoutUnitStats(unit, active));
        if (active) {
            clearAllPendingTacticalActions();
            hideTacticalPopup();
            setBoardHint(`FIELD ANOMALY · BLACKOUT — movement and attack are limited to adjacent squares. All attacks deal 1 damage. ${event.detail?.durationTurns ?? 2} turns remaining at activation.`);
        } else {
            setBoardHint("BLACKOUT dissipated. Original movement, attack values, tactical abilities, and field effects are restored.");
        }
        const selected = getSelectedUnit();
        if (selected) showUnitInfo(selected);
        updateBoardHighlights();
        updateTurnUI();
    });

    // ---------- Initialize ----------
    function initializeGame() {
        createBoard();
        updateCoins();
        updateTurnUI();
        setBoardHint(gameState.cheatEnabled
            ? "CHEAT MODE ON: choose either team's turn, place units anywhere, and use unlimited actions. Barriers remain until you press CLEAR WALLS."
            : "WHITE's first turn. Each side gets exactly 2 actions per turn. Summoning costs coins; moving does not. After the second action, the turn changes automatically.");
        updateCheatUI();
        console.log("NULLFIELD initialized.");
    }

    initializeGame();
})();
