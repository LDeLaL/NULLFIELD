/* =========================================
   NULLFIELD - CHROMEMAC
   Exact three-square movement in all eight directions.
   Landing strike damages all eight adjacent squares after a successful move.
   ========================================= */
(function () {
    "use strict";

    const BOARD_SIZE = 20;
    const MOVE_DISTANCE = 3;
    const DIRECTIONS = [
        [-1, -1], [-1, 0], [-1, 1],
        [0, -1],            [0, 1],
        [1, -1],  [1, 0],   [1, 1]
    ];

    const ChromeMAC = {
        id: "chromemac",
        name: "ChromeMAC",
        cost: 12,
        health: 4,
        attack: 0,
        movement: MOVE_DISTANCE,
        range: "8 ADJACENT",
        description:
            "Moves exactly three squares in any of the eight directions. It jumps directly to the destination; the two intermediate squares are not destinations. The landing square must be empty. After moving, it deals 2 damage to enemy units in all eight adjacent squares around its landing square. ENFUSE costs 8 coins and deals 4 damage to enemy units only within a three-square radius; allied units are unaffected. Activating ENFUSE consumes one action.",
        images: {
            WHITE: "./assets/pieces/ChromeMAC-white.png",
            BLACK: "./assets/pieces/ChromeMAC-black.png"
        },

        getMoveTargets(row, col) {
            return DIRECTIONS
                .map(([dr, dc]) => ({
                    row: row + dr * MOVE_DISTANCE,
                    col: col + dc * MOVE_DISTANCE
                }))
                .filter(pos =>
                    pos.row >= 0 && pos.row < BOARD_SIZE &&
                    pos.col >= 0 && pos.col < BOARD_SIZE
                );
        },

        // ChromeMAC has no direct click-to-attack action. Its basic damage
        // resolves automatically around its landing square after a move.
        getAttackTargets() {
            return [];
        }
    };

    window.NULLFIELD_PIECES = window.NULLFIELD_PIECES || {};
    window.NULLFIELD_PIECES.ChromeMAC = ChromeMAC;
})();
