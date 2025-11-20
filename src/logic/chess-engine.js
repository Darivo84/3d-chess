/**
 * Helper to convert array coordinates to chess notation (e.g., [7, 4] -> 'e1')
 * @param {number} row 
 * @param {number} col 
 * @returns {string}
 */
export const toChessNotation = (row, col) => {
    const file = String.fromCharCode('a'.charCodeAt(0) + col);
    const rank = 8 - row;
    return `${file}${rank}`;
};

/**
 * Logic to generate raw, unfiltered moves for a piece.
 * @param {number} row - Piece row.
 * @param {number} col - Piece column.
 * @param {Array<Array<object|null>>} board - Current game board state.
 * @param {boolean} isForAttackCheck - If true, pawns attack diagonally even if empty.
 * @returns {Array<[number, number]>} List of target [row, col] coordinates.
 */
export function getRawMoves(row, col, board, isForAttackCheck = false) {
    const piece = board[row][col];
    if (!piece) return [];
    
    const moves = [];
    const { type, color } = piece;
    
    // === RAW PAWN MOVEMENT ===
    if (type === 'pawn') {
        const direction = color === 'white' ? -1 : 1;
        const startRow = color === 'white' ? 6 : 1;
        
        // Forward move (only if square is empty)
        const nextRow = row + direction;
        if (!isForAttackCheck && nextRow >= 0 && nextRow < 8 && !board[nextRow][col]) {
            moves.push([nextRow, col]);
            
            // Double move (only if square is empty and on start row)
            if (row === startRow && !board[row + 2 * direction][col]) {
                moves.push([row + 2 * direction, col]);
            }
        }
        
        // Diagonal captures (include opponent piece or for attack detection)
        for (let dc of [-1, 1]) {
            const newCol = col + dc;
            if (newCol >= 0 && newCol < 8 && nextRow >= 0 && nextRow < 8) {
                const target = board[nextRow][newCol];
                // For attack check, pawns attack diagonally even if empty
                if (isForAttackCheck || (target && target.color !== color)) { 
                    moves.push([nextRow, newCol]);
                }
            }
        }
    // === RAW SLIDING/JUMPING MOVEMENT ===
    } else {
        const moveVectors = {
            'rook': [[0, 1], [0, -1], [1, 0], [-1, 0]],
            'bishop': [[1, 1], [1, -1], [-1, 1], [-1, -1]],
            'queen': [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]],
            'knight': [[2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]],
            'king': [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]
        };
        
        const directions = moveVectors[type] || [];
        
        if (type === 'knight' || type === 'king') {
            for (let [dr, dc] of directions) {
                const r = row + dr, c = col + dc;
                if (r >= 0 && r < 8 && c >= 0 && c < 8) {
                    // Check if square is empty or has opponent's piece
                    if (isForAttackCheck || !board[r][c] || board[r][c].color !== color) {
                        moves.push([r, c]);
                    }
                }
            }
        } else if (type === 'rook' || type === 'bishop' || type === 'queen') {
            for (let [dr, dc] of directions) {
                let r = row + dr, c = col + dc;
                while (r >= 0 && r < 8 && c >= 0 && c < 8) {
                    if (!board[r][c]) {
                        moves.push([r, c]);
                    } else {
                        if (board[r][c].color !== color) moves.push([r, c]);
                        break;
                    }
                    r += dr;
                    c += dc;
                }
            }
        }
    }
    
    return moves;
}

/**
 * Detects if a square is attacked by an opponent's piece.
 * @param {number} row - The row to check.
 * @param {number} col - The column to check.
 * @param {Array<Array<object|null>>} board - Current game board state.
 * @param {string} attackingColor - The color of the pieces that might be attacking.
 * @returns {boolean} True if the square is attacked.
 */
export function isSquareAttacked(row, col, board, attackingColor) {
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const piece = board[r][c];
            if (piece && piece.color === attackingColor) {
                const rawMoves = getRawMoves(r, c, board, true);
                if (rawMoves.some(([targetR, targetC]) => targetR === row && targetC === col)) {
                    return true;
                }
            }
        }
    }
    return false;
}

/**
 * Locates the position of the specified king.
 * @param {Array<Array<object|null>>} board - Current game board state.
 * @param {string} color - 'white' or 'black'.
 * @returns {[number, number]|null} [row, col] of the king.
 */
export function findKing(board, color) {
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const piece = board[r][c];
            if (piece && piece.type === 'king' && piece.color === color) {
                return [r, c];
            }
        }
    }
    return null; 
}

/**
 * Checks if a King is currently in Check.
 * @param {Array<Array<object|null>>} board - Current game board state.
 * @param {string} color - The color of the king to check.
 * @returns {boolean} True if the king is in check.
 */
export function isKingInCheck(board, color) {
    const kingPos = findKing(board, color);
    if (!kingPos) return false;

    const attackingColor = color === 'white' ? 'black' : 'white';
    return isSquareAttacked(kingPos[0], kingPos[1], board, attackingColor);
}

/**
 * Generates legal moves for a piece, filtered by the "not-in-check" rule.
 * @param {number} row - Piece row.
 * @param {number} col - Piece column.
 * @param {Array<Array<object|null>>} board - Current game board state.
 * @returns {Array<[number, number]>} List of legal target [row, col] coordinates.
 */
export function getLegalMoves(row, col, board) {
    const piece = board[row][col];
    if (!piece) return [];
    
    const rawMoves = getRawMoves(row, col, board, false);
    const legalMoves = [];
    const color = piece.color;

    rawMoves.forEach(([targetR, targetC]) => {
        // Test the move on a temporary board
        const tempBoard = board.map(r => [...r]);
        // Preserve piece data before overwrite
        const movingPiece = tempBoard[row][col]; 
        
        tempBoard[targetR][targetC] = movingPiece;
        tempBoard[row][col] = null;

        // If the king is NOT in check after the move, it's legal
        if (!isKingInCheck(tempBoard, color)) {
            legalMoves.push([targetR, targetC]);
        }
    });

    return legalMoves;
}
  
/**
 * Generates all legal moves for the current player. Used for checkmate/stalemate.
 * @param {Array<Array<object|null>>} board - Current game board state.
 * @param {string} color - The color of the player.
 * @returns {Array<object>} List of moves including from/to coordinates.
 */
export function getAllLegalMoves(board, color) {
    const allMoves = [];
    for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
            const piece = board[r][c];
            if (piece && piece.color === color) {
                const pieceMoves = getLegalMoves(r, c, board);
                if (pieceMoves.length > 0) {
                    allMoves.push(...pieceMoves.map(move => ({
                        fromR: r, fromC: c, toR: move[0], toC: move[1]
                    })));
                }
            }
        }
    }
    return allMoves;
}