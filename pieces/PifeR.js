/* =========================================
   NULLFIELD - PIFER
   Eight-square diagonal movement and attack
   ========================================= */
(function () {
    "use strict";

    const BOARD_SIZE = 20;
    const DIRECTIONS = [
        [-1, -1], // up-left
        [-1, 1],  // up-right
        [1, -1],  // down-left
        [1, 1]    // down-right
    ];

    const PifeR = {
        id: "pifer",
        name: "PifeR",
        cost: 4,
        health: 5,
        attack: 2,
        movement: 8,
        range: 8,
        description:
            "Moves and attacks up to eight squares in any diagonal direction. Other directions are not allowed. An occupied square can be targeted, but blocks the diagonal path beyond it.",
        images: {
            WHITE: "./assets/pieces/PifeR-white.png",
            BLACK: "./assets/pieces/PifeR-black.png"
        },

        getMoveTargets(row, col, getUnitAt) {
            return this.getTargets(row, col, getUnitAt);
        },

        getAttackTargets(row, col, getUnitAt) {
            return this.getTargets(row, col, getUnitAt);
        },

        getTargets(row, col, getUnitAt) {
            const targets = [];

            for (const [dr, dc] of DIRECTIONS) {
                for (let distance = 1; distance <= 8; distance += 1) {
                    const targetRow = row + dr * distance;
                    const targetCol = col + dc * distance;

                    if (
                        targetRow < 0 || targetRow >= BOARD_SIZE ||
                        targetCol < 0 || targetCol >= BOARD_SIZE
                    ) {
                        break;
                    }

                    targets.push({ row: targetRow, col: targetCol });

                    // The occupied square remains a valid target, but blocks squares beyond it.
                    if (getUnitAt?.(targetRow, targetCol)) break;
                }
            }

            return targets;
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.PifeR = PifeR;
})();
