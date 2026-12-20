/* =========================================
   NULLFIELD - RAES
   Five-square orthogonal movement and HARDCORE tactical ability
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

    const Raes = {
        id: "raes",
        name: "Raes",
        cost: 4,
        health: 3,
        attack: 1,
        movement: 5,
        range: 5,
        description:
            "Moves and attacks up to five squares in a straight orthogonal line. HARDCORE costs 3 coins and consumes one action when activated. It empowers Raes's next successful landing to deal 1 damage to enemy units in the surrounding 8 squares. If unused, the charge remains active across turns. Right-click Raes to open its tactical command.",
        images: {
            WHITE: "./assets/pieces/raes-white.png",
            BLACK: "./assets/pieces/raes-black.png"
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
                for (let distance = 1; distance <= 5; distance += 1) {
                    const targetRow = row + dr * distance;
                    const targetCol = col + dc * distance;

                    if (
                        targetRow < 0 || targetRow >= BOARD_SIZE ||
                        targetCol < 0 || targetCol >= BOARD_SIZE
                    ) {
                        break;
                    }

                    targets.push({ row: targetRow, col: targetCol });

                    // An occupied square can be attacked, but blocks the line beyond it.
                    if (getUnitAt?.(targetRow, targetCol)) break;
                }
            }

            return targets;
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.Raes = Raes;
})();
