/* =========================================
   NULLFIELD - KILIKAL
   One-square orthogonal movement with KILLUST tactical ability
   ========================================= */
(function () {
    "use strict";

    const BOARD_SIZE = 20;
    const DIRECTIONS = [
        [-1, 0], // up
        [1, 0],  // down
        [0, -1], // left
        [0, 1]   // right
    ];

    const Kilikal = {
        id: "kilikal",
        name: "Kilikal",
        cost: 4,
        health: 2,
        attack: 3,
        movement: 1,
        range: 1,
        description:
            "Moves and attacks one square in any orthogonal direction. KILLUST costs 3 coins and consumes one action when activated. It increases movement and attack range to two orthogonal squares until Kilikal next completes a successful move or attack. If unused, the effect remains active across turns.",
        images: {
            WHITE: "./assets/pieces/kilikal-white.png",
            BLACK: "./assets/pieces/kilikal-black.png"
        },

        getMoveTargets(row, col, getUnitAt, unit) {
            return this.getTargets(row, col, getUnitAt, unit);
        },

        getAttackTargets(row, col, getUnitAt, unit) {
            return this.getTargets(row, col, getUnitAt, unit);
        },

        getTargets(row, col, getUnitAt, unit) {
            const targets = [];
            const maxDistance = unit?.killustActive ? 2 : 1;

            for (const [dr, dc] of DIRECTIONS) {
                for (let distance = 1; distance <= maxDistance; distance += 1) {
                    const targetRow = row + dr * distance;
                    const targetCol = col + dc * distance;

                    if (
                        targetRow < 0 || targetRow >= BOARD_SIZE ||
                        targetCol < 0 || targetCol >= BOARD_SIZE
                    ) {
                        break;
                    }

                    targets.push({ row: targetRow, col: targetCol });

                    // A unit can be targeted on its square, but blocks anything behind it.
                    if (getUnitAt?.(targetRow, targetCol)) break;
                }
            }

            return targets;
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.Kilikal = Kilikal;
})();
