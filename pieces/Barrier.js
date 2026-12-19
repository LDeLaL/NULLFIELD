/* =========================================
   NULLFIELD - BARRIER
   A movable one-square defensive obstacle.
   It has no direct attack and blocks unit movement,
   placement, and eligible ranged attack lanes by occupying a tile.
   ========================================= */
(function () {
    "use strict";

    const BOARD_SIZE = 20;
    const DIRECTIONS = [
        [-1, -1], [-1, 0], [-1, 1],
        [0, -1],            [0, 1],
        [1, -1],  [1, 0],   [1, 1]
    ];

    const Barrier = {
        id: "barrier",
        name: "Barrier",
        special: true,
        cost: 2,
        health: 1,
        attack: 0,
        movement: 1,
        range: 0,
        description:
            "A defensive wall. It moves one square in any of the eight directions, cannot attack, and occupies its tile so neither team can enter it. It also blocks eligible ranged attack lanes until it is destroyed.",
        images: {
            WHITE: "./assets/pieces/barrier-white.png",
            BLACK: "./assets/pieces/barrier-black.png"
        },
        movementOffsets: DIRECTIONS,

        getMoveTargets(row, col) {
            return DIRECTIONS
                .map(([dr, dc]) => ({ row: row + dr, col: col + dc }))
                .filter(({ row: targetRow, col: targetCol }) =>
                    targetRow >= 0 && targetRow < BOARD_SIZE &&
                    targetCol >= 0 && targetCol < BOARD_SIZE
                );
        },

        getAttackTargets() {
            return [];
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.Barrier = Barrier;
})();
