export const bonusGames = Object.freeze({
    'memory-match': {
        name: 'Memory Match',
        icon: '✦',
        instructions: 'Flip two cards to find a pair. A match earns another turn.',
        options: [['solo', 'Solo'], ['2p', '2 players']]
    },
    'number-slide': {
        name: 'Number Slide',
        icon: '▦',
        instructions: 'Slide a tile into the empty space. Put the numbers in order with the space last.',
        options: [['3', '3×3'], ['4', '4×4']]
    },
    'last-token': {
        name: 'Last Token',
        icon: '●',
        instructions: 'Take one, two, or three tokens per turn. Take the last token to win.',
        options: [['ai', 'vs AI'], ['2p', '2 players']]
    }
});

export function isBonusGame(id) {
    return Object.hasOwn(bonusGames, id);
}

const defaultRandom = upper => Math.floor(Math.random() * upper);

export function adjacent(a, b, size) {
    return Math.abs(Math.floor(a / size) - Math.floor(b / size)) + Math.abs(a % size - b % size) === 1;
}

export function isSolved(board) {
    return board.every((value, index) => value === (index + 1) % board.length);
}

function shuffledBoard(size, random) {
    const board = Array.from({ length: size * size }, (_, index) => (index + 1) % (size * size));
    let empty = board.length - 1;
    let previous = -1;
    // Walk through legal moves from the solved position, so every shuffle is solvable.
    for (let step = 0; step < (size === 3 ? 38 : 75) || isSolved(board); step++) {
        const neighbors = board.map((_, index) => index)
            .filter(index => index !== previous && adjacent(index, empty, size));
        const next = neighbors[random(neighbors.length)];
        [board[empty], board[next]] = [board[next], board[empty]];
        previous = empty;
        empty = next;
    }
    return board;
}

function newMemory(first, players, random) {
    const deck = Array.from({ length: 16 }, (_, index) => index % 8);
    for (let index = deck.length - 1; index > 0; index--) {
        const other = random(index + 1);
        [deck[index], deck[other]] = [deck[other], deck[index]];
    }
    return {
        deck, matched: Array(16).fill(null), revealed: [], scores: Array(players).fill(0),
        turn: first, attempts: 0, winner: null
    };
}

function playMemory(round, player, move) {
    if (player !== round.turn) return 'Wait for your turn.';
    if (move.kind === 'cover' && round.revealed.length === 2) {
        round.revealed = [];
        round.turn = (player + 1) % round.scores.length;
        return;
    }
    const { index } = move;
    if (move.kind !== 'flip' || !Number.isInteger(index) || index < 0 || index >= round.deck.length ||
        round.matched[index] !== null || round.revealed.includes(index) || round.revealed.length === 2) {
        return 'Choose a face-down card.';
    }
    round.revealed.push(index);
    if (round.revealed.length !== 2) return;
    round.attempts++;
    const [a, b] = round.revealed;
    if (round.deck[a] !== round.deck[b]) return;
    round.matched[a] = round.matched[b] = player;
    round.scores[player]++;
    round.revealed = [];
    if (round.matched.every(owner => owner !== null)) {
        const [aScore, bScore] = round.scores;
        round.winner = round.scores.length === 1 ? 0 : aScore === bScore ? 'draw' : aScore > bScore ? 0 : 1;
    }
}

function playSlide(round, player, move) {
    const board = round.boards[player];
    if (move.moves !== round.moves[player]) return 'Your board changed. Try the move again.';
    const empty = board.indexOf(0);
    const { index } = move;
    if (move.kind !== 'slide' || !Number.isInteger(index) || index < 0 || index >= board.length ||
        !adjacent(index, empty, round.size)) return 'Choose a tile next to the empty space.';
    [board[index], board[empty]] = [board[empty], board[index]];
    round.moves[player]++;
    if (isSolved(board)) round.winner = player;
}

function playTokens(round, player, move) {
    if (round.turn !== player) return 'Wait for your turn.';
    const { count } = move;
    if (move.kind !== 'take' || !Number.isInteger(count) || count < 1 || count > Math.min(3, round.remaining)) {
        return 'Take one, two, or three of the remaining tokens.';
    }
    round.remaining -= count;
    round.last = { player, count };
    if (round.remaining === 0) round.winner = player;
    else round.turn = 1 - player;
}

export function createBonusRound(game, { first = 0, players = 2, size = 3, random = defaultRandom } = {}) {
    if (game === 'memory-match') return newMemory(first, players, random);
    if (game === 'number-slide') {
        const board = shuffledBoard(size, random);
        return { size, boards: Array.from({ length: players }, () => board.slice()), moves: Array(players).fill(0), winner: null };
    }
    return { remaining: 21, last: null, turn: first, winner: null };
}

export function playBonusMove(game, round, player, move) {
    if (round.winner !== null) return 'This round has ended.';
    if (game === 'memory-match') return playMemory(round, player, move);
    if (game === 'number-slide') return playSlide(round, player, move);
    return playTokens(round, player, move);
}

export function bonusView(game, round, player) {
    if (game === 'memory-match') {
        const { matched, revealed, scores, turn, attempts, winner } = round;
        const faces = round.deck.map((face, index) =>
            matched[index] !== null || revealed.includes(index) ? face : null);
        return { faces, matched, revealed, scores, turn, attempts, winner };
    }
    if (game === 'number-slide') {
        const { id, size, boards, moves, winner } = round;
        return { id, size, board: boards[player], moves, winner };
    }
    return round;
}

export function chooseTokenMove(remaining) {
    return remaining % 4 || 1;
}
