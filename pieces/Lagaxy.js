/* =========================================
   NULLFIELD - LAGAXY
   One-square movement, three-column ranged attacks,
   and the LAGAXY tactical teleport blast
   ========================================= */
(function () {
    "use strict";

    const BOARD_SIZE = 20;
    const DIRECTIONS = [
        [-1, -1], [-1, 0], [-1, 1],
        [0, -1],            [0, 1],
        [1, -1],  [1, 0],   [1, 1]
    ];

    const Lagaxy = {
        id: "lagaxy",
        name: "Lagaxy",
        cost: 13,
        health: 8,
        attack: 2,
        movement: 1,
        range: "3 FULL COLUMNS",
        description:
            "Moves one square in any of the eight directions. It can attack enemy units in its own vertical column or either adjacent column for 2 damage without moving; however, when it captures an enemy in its one-square movement range, it advances into that square. Its tactical ability costs 12 coins and consumes one action when activated: choose an empty square in those columns, teleport there, then deal 6 damage to enemy units in the surrounding eight squares. The armed teleport remains available until used or canceled.",
        images: {
            WHITE: "./assets/pieces/lagaxy-white.png",
            BLACK: "./assets/pieces/lagaxy-black.png"
        },

        getMoveTargets(row, col) {
            return DIRECTIONS
                .map(([dr, dc]) => ({ row: row + dr, col: col + dc }))
                .filter(pos =>
                    pos.row >= 0 && pos.row < BOARD_SIZE &&
                    pos.col >= 0 && pos.col < BOARD_SIZE
                );
        },

        getAttackTargets(row, col) {
            const targets = [];
            const firstCol = Math.max(0, col - 1);
            const lastCol = Math.min(BOARD_SIZE - 1, col + 1);

            // The three complete vertical columns are attack lanes.
            // Units do not block these attacks, and Lagaxy never moves to attack.
            for (let targetCol = firstCol; targetCol <= lastCol; targetCol += 1) {
                for (let targetRow = 0; targetRow < BOARD_SIZE; targetRow += 1) {
                    if (targetRow === row && targetCol === col) continue;
                    targets.push({ row: targetRow, col: targetCol });
                }
            }

            return targets;
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.Lagaxy = Lagaxy;
})();
