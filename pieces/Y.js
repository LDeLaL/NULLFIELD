/* =========================================
   NULLFIELD - Y
   One-square orthogonal movement and up to six
   squares along the two forward diagonals
   ========================================= */
(function () {
    "use strict";

    const BOARD_SIZE = 20;
    const ORTHOGONAL_DIRECTIONS = [
        [-1, 0], // up
        [1, 0],  // down
        [0, -1], // left
        [0, 1]   // right
    ];
    const FORWARD_DIAGONAL_COLUMNS = [-1, 1];
    const MAX_FORWARD_DIAGONAL_DISTANCE = 6;

    const Y = {
        id: "y",
        name: "Y",
        cost: 2,
        health: 4,
        attack: 1,
        movement: MAX_FORWARD_DIAGONAL_DISTANCE,
        range: MAX_FORWARD_DIAGONAL_DISTANCE,
        description:
            "Moves one square forward, backward, left, or right. It can also move and attack up to six squares along either of its two forward diagonals. Other units block its diagonal path; an occupied square can be targeted, but squares beyond it cannot.",
        images: {
            WHITE: "./assets/pieces/Y-white.png",
            BLACK: "./assets/pieces/Y-black.png"
        },

        getMoveTargets(row, col, getUnitAt, unit) {
            return this.getTargets(row, col, getUnitAt, unit);
        },

        getAttackTargets(row, col, getUnitAt, unit) {
            return this.getTargets(row, col, getUnitAt, unit);
        },

        getTargets(row, col, getUnitAt, unit) {
            const targets = new Map();
            const addTarget = (targetRow, targetCol) => {
                if (
                    targetRow < 0 || targetRow >= BOARD_SIZE ||
                    targetCol < 0 || targetCol >= BOARD_SIZE
                ) {
                    return false;
                }

                targets.set(`${targetRow},${targetCol}`, {
                    row: targetRow,
                    col: targetCol
                });
                return true;
            };

            // One square in any of the four orthogonal directions.
            for (const [dr, dc] of ORTHOGONAL_DIRECTIONS) {
                addTarget(row + dr, col + dc);
            }

            // White advances toward decreasing rows; Black advances toward increasing rows.
            const forward = unit?.team === "BLACK" ? 1 : -1;

            // Up to six squares on the two forward diagonals only.
            for (const dc of FORWARD_DIAGONAL_COLUMNS) {
                for (let distance = 1; distance <= MAX_FORWARD_DIAGONAL_DISTANCE; distance += 1) {
                    const targetRow = row + forward * distance;
                    const targetCol = col + dc * distance;

                    if (!addTarget(targetRow, targetCol)) break;

                    // The occupied square is still a valid attack target, but blocks the ray.
                    if (getUnitAt?.(targetRow, targetCol)) break;
                }
            }

            return [...targets.values()];
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.Y = Y;
})();
