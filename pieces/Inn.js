
/* =========================================
   NULLFIELD - INN
   Piece Configuration
   ========================================= */

(function () {

    const BOARD_SIZE = 20;

    // Basic statistics
    const Inn = {

        id: "inn",

        name: "Inn",

        cost: 1,

        health: 1,

        attack: 1,

        movement: 1,

        range: 1,

        // Piece images
        images: {
            WHITE: "assets/pieces/inn-white.png",
            BLACK: "assets/pieces/inn-black.png"
        },

        // Movement directions
        movementOffsets: [
            [-1, -1],
            [-1,  0],
            [-1,  1],

            [ 0, -1],
            [ 0,  1],

            [ 1, -1],
            [ 1,  0],
            [ 1,  1]
        ],

        // Get available movement coordinates
        getMoveTargets(row, col) {

            return this.movementOffsets

                .map(([dr, dc]) => ({
                    row: row + dr,
                    col: col + dc
                }))

                .filter(pos =>
                    pos.row >= 0 &&
                    pos.row < BOARD_SIZE &&
                    pos.col >= 0 &&
                    pos.col < BOARD_SIZE
                );

        },

        // Attack range
        getAttackTargets(row, col) {

            return this.getMoveTargets(row, col);

        }

    };

    // Register piece
    window.NULLFIELD_PIECES =
        window.NULLFIELD_PIECES || {};

    window.NULLFIELD_PIECES.Inn = Inn;

})();
