/* =========================================
   NULLFIELD - OERT
   Three-square orthogonal movement with endpoint side-steps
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

    const Oert = {
        id: "oert",
        name: "Oert",
        cost: 2,
        health: 2,
        attack: 1,
        movement: 3,
        range: 3,
        description:
            "Moves up to three squares in a straight orthogonal line. From the third square, it may move one square sideways. It cannot pass through occupied squares, and its attack range follows the same pattern.",
        images: {
            WHITE: "./assets/pieces/oert-white.png",
            BLACK: "./assets/pieces/oert-black.png"
        },

        getMoveTargets(row, col, getUnitAt) {
            return this.getTargets(row, col, getUnitAt);
        },

        getAttackTargets(row, col, getUnitAt) {
            return this.getTargets(row, col, getUnitAt);
        },

        getTargets(row, col, getUnitAt) {
            const targets = new Map();

            for (const [dr, dc] of DIRECTIONS) {
                let endRow = row;
                let endCol = col;
                let blocked = false;

                // Travel in a straight line, stopping at the first occupied square.
                for (let distance = 1; distance <= 3; distance++) {
                    const targetRow = row + dr * distance;
                    const targetCol = col + dc * distance;

                    if (
                        targetRow < 0 || targetRow >= BOARD_SIZE ||
                        targetCol < 0 || targetCol >= BOARD_SIZE
                    ) {
                        blocked = true;
                        break;
                    }

                    endRow = targetRow;
                    endCol = targetCol;
                    targets.set(`${targetRow},${targetCol}`, {
                        row: targetRow,
                        col: targetCol
                    });

                    // An occupied square may be attacked, but blocks everything beyond it.
                    if (getUnitAt?.(targetRow, targetCol)) {
                        blocked = true;
                        break;
                    }
                }

                // Side-step is available only when the full three-square line is clear.
                if (!blocked && endRow === row + dr * 3 && endCol === col + dc * 3) {
                    const sideDirections = dr !== 0
                        ? [[0, -1], [0, 1]]
                        : [[-1, 0], [1, 0]];

                    for (const [sideDr, sideDc] of sideDirections) {
                        const sideRow = endRow + sideDr;
                        const sideCol = endCol + sideDc;

                        if (
                            sideRow >= 0 && sideRow < BOARD_SIZE &&
                            sideCol >= 0 && sideCol < BOARD_SIZE
                        ) {
                            targets.set(`${sideRow},${sideCol}`, {
                                row: sideRow,
                                col: sideCol
                            });
                        }
                    }
                }
            }

            return [...targets.values()];
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.Oert = Oert;
})();
