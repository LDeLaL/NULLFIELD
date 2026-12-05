/* =========================================
   NULLFIELD - INN
   Piece Configuration
   ========================================= */

(function () {
    "use strict";

    const BOARD_SIZE = 20;

    const Inn = {
        id: "inn",
        name: "Inn",
        cost: 1,
        health: 1,
        attack: 1,
        movement: 1,
        range: 1,

        description: "A basic unit. It can move and attack one square in any of the eight directions.",

        images: {
            WHITE: "assets/pieces/inn-white.png",
            BLACK: "assets/pieces/inn-black.png"
        },

        movementOffsets: [
            [-1, -1], [-1, 0], [-1, 1],
            [0, -1],            [0, 1],
            [1, -1],  [1, 0],   [1, 1]
        ],

        getMoveTargets(row, col) {
            return this.movementOffsets
                .map(([dr, dc]) => ({ row: row + dr, col: col + dc }))
                .filter(({ row: targetRow, col: targetCol }) =>
                    targetRow >= 0 && targetRow < BOARD_SIZE &&
                    targetCol >= 0 && targetCol < BOARD_SIZE
                );
        },

        getAttackTargets(row, col) {
            return this.getMoveTargets(row, col);
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.Inn = Inn;
})();
