/* =========================================
   NULLFIELD - ALIPADRA
   Fixed 12-square jump movement and attack
   ========================================= */
(function () {
    "use strict";

    const BOARD_SIZE = 20;

    // Board coordinates use rows increasing downward and columns increasing rightward.
    // These are the user's exact (x, y) destinations converted to (row, col) offsets.
    // There is no path traversal: only the twelve destination squares are reachable.
    const TARGET_OFFSETS = [
        [-3,  0], // ( 0,  3)
        [-3,  2], // ( 2,  3)
        [-3, -2], // (-2,  3)
        [ 0,  3], // ( 3,  0)
        [-2,  3], // ( 3,  2)
        [ 2,  3], // ( 3, -2)
        [ 3,  0], // ( 0, -3)
        [ 3,  2], // ( 2, -3)
        [ 3, -2], // (-2, -3)
        [ 0, -3], // (-3,  0)
        [-2, -3], // (-3,  2)
        [ 2, -3]  // (-3, -2)
    ];

    const Alipadra = {
        id: "alipadra",
        name: "Alipadra",
        cost: 7,
        health: 6,
        attack: 2,
        movement: 3,
        range: 3,
        description:
            "Moves and attacks on twelve fixed destination squares: three squares along any orthogonal direction, plus the two side-offset squares at the end of each direction. Intermediate squares are not included; Alipadra jumps directly to a destination.",
        images: {
            WHITE: "./assets/pieces/Alipadra-white.png",
            BLACK: "./assets/pieces/Alipadra-black.png"
        },

        getMoveTargets(row, col) {
            return this.getTargets(row, col);
        },

        getAttackTargets(row, col) {
            return this.getTargets(row, col);
        },

        getTargets(row, col) {
            return TARGET_OFFSETS
                .map(([rowOffset, colOffset]) => ({
                    row: row + rowOffset,
                    col: col + colOffset
                }))
                .filter(({ row: targetRow, col: targetCol }) =>
                    targetRow >= 0 && targetRow < BOARD_SIZE &&
                    targetCol >= 0 && targetCol < BOARD_SIZE
                );
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.Alipadra = Alipadra;
})();
