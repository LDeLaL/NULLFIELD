/* =========================================
   NULLFIELD - LUMIN
   Full horizontal-row movement and SOLVERN
   ========================================= */
(function () {
    "use strict";

    const BOARD_SIZE = 20;

    const Lumin = {
        id: "lumin",
        name: "Lumin",
        cost: 8,
        health: 3,
        attack: 3,
        movement: "ROW + 1",
        range: "FULL ROW",
        description:
            "Moves and attacks to any square along its horizontal row, and one square forward or backward in the same column. SOLVERN costs 8 coins and deals 3 damage to every other unit on Lumin's horizontal row, including allied units.",
        images: {
            WHITE: "./assets/pieces/lumin-white.png",
            BLACK: "./assets/pieces/lumin-black.png"
        },

        getMoveTargets(row, col) {
            return this.getTargets(row, col);
        },

        getAttackTargets(row, col) {
            return this.getTargets(row, col);
        },

        getTargets(row, col) {
            const targets = new Map();
            const addTarget = (targetRow, targetCol) => {
                if (
                    targetRow < 0 || targetRow >= BOARD_SIZE ||
                    targetCol < 0 || targetCol >= BOARD_SIZE
                ) return;

                targets.set(`${targetRow},${targetCol}`, {
                    row: targetRow,
                    col: targetCol
                });
            };

            // Any square on the same horizontal row (other than Lumin's own square).
            for (let targetCol = 0; targetCol < BOARD_SIZE; targetCol += 1) {
                if (targetCol !== col) addTarget(row, targetCol);
            }

            // One square forward and backward in the same column.
            addTarget(row - 1, col);
            addTarget(row + 1, col);

            return [...targets.values()];
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.Lumin = Lumin;
})();
