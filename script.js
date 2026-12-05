
/* =========================================
   NULLFIELD
   Main Game System
   ========================================= */


// =========================================
// 1. GAME SETTINGS
// =========================================

const BOARD_SIZE = 20;

// 초기 코인 수 (추후 변경 가능)
const INITIAL_COINS = 0;


// =========================================
// 2. GAME STATE
// =========================================

const gameState = {

    currentTurn: "WHITE",

    coins: {
        WHITE: INITIAL_COINS,
        BLACK: INITIAL_COINS
    },

    actions: {
        summonUsed: false,
        moveUsed: false
    }

};


// =========================================
// 3. HTML ELEMENTS
// =========================================

const elements = {

    board: document.getElementById("chessboard"),

    currentTurn: document.getElementById("current-turn"),

    whiteCoins: document.getElementById("white-coins"),
    blackCoins: document.getElementById("black-coins"),

    whitePanel: document.getElementById("white-panel"),
    blackPanel: document.getElementById("black-panel"),

    whitePieceList: document.getElementById("white-piece-list"),
    blackPieceList: document.getElementById("black-piece-list"),

    actionStatus: document.getElementById("action-status"),

    endTurnButton: document.getElementById("end-turn-button"),
    restartButton: document.getElementById("restart-button"),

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


// =========================================
// 4. BOARD GENERATION
// =========================================

function createBoard() {

    elements.board.innerHTML = "";

    elements.board.dataset.size = `${BOARD_SIZE}x${BOARD_SIZE}`;

    elements.board.setAttribute(
        "aria-label",
        `${BOARD_SIZE} by ${BOARD_SIZE} game board`
    );

    for (let row = 0; row < BOARD_SIZE; row++) {

        for (let col = 0; col < BOARD_SIZE; col++) {

            const square = document.createElement("button");

            const file = String.fromCharCode(65 + col);
            const rank = BOARD_SIZE - row;

            const coordinate = `${file}${rank}`;

            // Square properties

            square.type = "button";

            square.classList.add("board-square");

            const isLight = (row + col) % 2 === 0;

            square.classList.add(
                isLight ? "light-square" : "dark-square"
            );

            square.dataset.row = row;
            square.dataset.col = col;
            square.dataset.coordinate = coordinate;

            square.setAttribute(
                "aria-label",
                `${coordinate}, empty square`
            );

            square.title = coordinate;

            elements.board.appendChild(square);

        }

    }

}


// =========================================
// 5. COIN SYSTEM
// =========================================

function updateCoins() {

    elements.whiteCoins.textContent =
        gameState.coins.WHITE.toLocaleString();

    elements.blackCoins.textContent =
        gameState.coins.BLACK.toLocaleString();

}


// Add coins

function addCoins(team, amount) {

    if (!isValidTeam(team)) return false;

    if (!Number.isSafeInteger(amount) || amount <= 0) {
        return false;
    }

    if (!Number.isSafeInteger(gameState.coins[team] + amount)) {
        return false;
    }

    gameState.coins[team] += amount;

    updateCoins();

    return true;

}


// Spend coins

function spendCoins(team, amount) {

    if (!isValidTeam(team)) return false;

    if (!Number.isSafeInteger(amount) || amount <= 0) {
        return false;
    }

    if (gameState.coins[team] < amount) {
        return false;
    }

    gameState.coins[team] -= amount;

    updateCoins();

    return true;

}


// =========================================
// 6. TURN SYSTEM
// =========================================

function updateTurnUI() {

    const turn = gameState.currentTurn;

    elements.currentTurn.textContent = `${turn} TURN`;

    // Highlight active team

    elements.whitePanel.classList.toggle(
        "active-team",
        turn === "WHITE"
    );

    elements.blackPanel.classList.toggle(
        "active-team",
        turn === "BLACK"
    );

    // Update action status

    const summonStatus = gameState.actions.summonUsed
        ? "USED"
        : "AVAILABLE";

    const moveStatus = gameState.actions.moveUsed
        ? "USED"
        : "AVAILABLE";

    elements.actionStatus.children[0].textContent =
        `SUMMON: ${summonStatus}`;

    elements.actionStatus.children[1].textContent =
        `MOVE: ${moveStatus}`;

}


// Check valid team

function isValidTeam(team) {

    return team === "WHITE" || team === "BLACK";

}


// Check available action

function canUseAction(action, team = gameState.currentTurn) {

    if (team !== gameState.currentTurn) return false;

    if (action === "summon") {
        return !gameState.actions.summonUsed;
    }

    if (action === "move") {
        return !gameState.actions.moveUsed;
    }

    return false;

}


// Mark action as used

function useAction(action, team = gameState.currentTurn) {

    if (!canUseAction(action, team)) {
        return false;
    }

    if (action === "summon") {
        gameState.actions.summonUsed = true;
    }

    else if (action === "move") {
        gameState.actions.moveUsed = true;
    }

    updateTurnUI();

    return true;

}


// End current turn

function endTurn() {

    gameState.currentTurn =
        gameState.currentTurn === "WHITE"
            ? "BLACK"
            : "WHITE";

    // Reset actions for the next team

    gameState.actions.summonUsed = false;
    gameState.actions.moveUsed = false;

    updateTurnUI();

    window.dispatchEvent(
        new CustomEvent("nullfield:turnchange", {
            detail: {
                currentTurn: gameState.currentTurn
            }
        })
    );

}


// =========================================
// 7. UNIT INFORMATION
// =========================================

function clearUnitInformation() {

    elements.unitTeam.textContent = "NO UNIT SELECTED";

    elements.unitName.textContent = "---";
    elements.unitHealth.textContent = "---";
    elements.unitAttack.textContent = "---";
    elements.unitMovement.textContent = "---";
    elements.unitRange.textContent = "---";
    elements.unitCost.textContent = "---";

    elements.unitDescription.textContent =
        "Select a unit to view its information.";

    elements.unitImage.innerHTML = "";

}


// Display unit information

function showUnitInformation(unit) {

    if (!unit) return;

    elements.unitTeam.textContent = `${unit.team} TEAM`;

    elements.unitName.textContent = unit.name ?? "---";
    elements.unitHealth.textContent = unit.health ?? "---";
    elements.unitAttack.textContent = unit.attack ?? "---";
    elements.unitMovement.textContent = unit.movement ?? "---";
    elements.unitRange.textContent = unit.range ?? "---";
    elements.unitCost.textContent = unit.cost ?? "---";

    elements.unitDescription.textContent =
        unit.description ?? "No description available.";

    elements.unitImage.innerHTML = "";

    if (unit.image) {

        const image = document.createElement("img");

        image.src = unit.image;
        image.alt = unit.name ?? "Unit";

        elements.unitImage.appendChild(image);

    }

}


// =========================================
// 8. BOARD INTERACTION
// =========================================

elements.board.addEventListener("click", (event) => {

    const square = event.target.closest(".board-square");

    if (!square) return;

    if (!elements.board.contains(square)) return;

    const squareData = {

        row: Number(square.dataset.row),

        col: Number(square.dataset.col),

        coordinate: square.dataset.coordinate

    };

    // Event for future piece systems

    window.dispatchEvent(
        new CustomEvent("nullfield:squareclick", {
            detail: squareData
        })
    );

});


// =========================================
// 9. GAME RESET
// =========================================

function resetGame() {

    const confirmed = confirm(
        "Are you sure you want to restart the game?"
    );

    if (!confirmed) return;

    gameState.currentTurn = "WHITE";

    gameState.coins.WHITE = INITIAL_COINS;
    gameState.coins.BLACK = INITIAL_COINS;

    gameState.actions.summonUsed = false;
    gameState.actions.moveUsed = false;

    createBoard();

    updateCoins();
    updateTurnUI();

    clearUnitInformation();

    window.dispatchEvent(
        new CustomEvent("nullfield:reset")
    );

}


// =========================================
// 10. BUTTON EVENTS
// =========================================

elements.endTurnButton.addEventListener("click", endTurn);

elements.restartButton.addEventListener("click", resetGame);


// =========================================
// 11. PUBLIC GAME API
// =========================================

// Future piece modules can access the
// common game systems through this object.

window.NULLFIELD = {

    getState() {

        return {
            currentTurn: gameState.currentTurn,

            coins: { ...gameState.coins },

            actions: { ...gameState.actions }
        };

    },

    addCoins,

    spendCoins,

    canUseAction,

    useAction,

    endTurn,

    showUnitInformation,

    clearUnitInformation

};


// =========================================
// 12. INITIALIZE GAME
// =========================================

function initializeGame() {

    createBoard();

    updateCoins();

    updateTurnUI();

    clearUnitInformation();

    console.log("NULLFIELD initialized.");

}


// Start game

initializeGame();
