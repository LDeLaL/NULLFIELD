/* =========================================
   NULLFIELD - FIPLER
   One-square diagonal movement, blocked diagonal
   ranged attacks, and HYPER SHOT
   ========================================= */
(function () {
    "use strict";

    const BOARD_SIZE = 20;
    const DIAGONALS = [
        [-1, -1], // up-left
        [-1, 1],  // up-right
        [1, -1],  // down-left
        [1, 1]    // down-right
    ];

    const Fipler = {
        id: "fipler",
        name: "Fipler",
        cost: 10,
        health: 5,
        attack: 4,
        movement: 1,
        range: "DIAGONAL RAY",
        description:
            "Moves one square in any diagonal direction. Its basic attack deals 4 damage to an enemy anywhere along a diagonal without moving, but another unit blocks the line. Capturing an enemy on an adjacent diagonal square makes Fipler move into that square. HYPER SHOT costs 7 coins and consumes one action when activated. Choose one diagonal direction to send a piercing shot to the board edge, dealing 4 damage to every enemy unit along that ray. The armed shot remains available until used or canceled.",
        images: {
            WHITE: "./assets/pieces/fipler-white.png",
            BLACK: "./assets/pieces/fipler-black.png"
        },

        getMoveTargets(row, col) {
            return DIAGONALS
                .map(([dr, dc]) => ({ row: row + dr, col: col + dc }))
                .filter(pos =>
                    pos.row >= 0 && pos.row < BOARD_SIZE &&
                    pos.col >= 0 && pos.col < BOARD_SIZE
                );
        },

        getAttackTargets(row, col, getUnitAt) {
            const targets = [];

            for (const [dr, dc] of DIAGONALS) {
                for (let distance = 1; distance < BOARD_SIZE; distance += 1) {
                    const targetRow = row + dr * distance;
                    const targetCol = col + dc * distance;

                    if (
                        targetRow < 0 || targetRow >= BOARD_SIZE ||
                        targetCol < 0 || targetCol >= BOARD_SIZE
                    ) {
                        break;
                    }

                    // The occupied square can be attacked, but blocks anything behind it.
                    targets.push({ row: targetRow, col: targetCol });
                    if (getUnitAt?.(targetRow, targetCol)) break;
                }
            }

            return targets;
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.Fipler = Fipler;
})();
