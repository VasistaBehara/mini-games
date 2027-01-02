import { adjacent } from './bonus-rules.mjs';
import { grid, moveButton } from './board-ui.mjs';

const faces = [
    ['☀', 'Sun', 'sun'], ['☾', 'Moon', 'moon'], ['✦', 'Star', 'star'], ['◆', 'Diamond', 'diamond'],
    ['▲', 'Triangle', 'triangle'], ['♥', 'Heart', 'heart'], ['⬢', 'Hexagon', 'hexagon'], ['♣', 'Clover', 'clover']
];

export function countLabel(count, noun) {
    return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function makeText(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
}

function panel(text) {
    const wrapper = document.createElement('div');
    wrapper.className = 'bonus-panel';
    const stats = makeText('p', text);
    stats.className = 'bonus-stats';
    wrapper.append(stats);
    return wrapper;
}

function memoryBoard(round, player, move) {
    const wrapper = panel(round.scores.length === 1 ?
        `${round.scores[0]} of 8 pairs · ${countLabel(round.attempts, 'attempt')}` :
        `Player 1: ${countLabel(round.scores[0], 'pair')} · Player 2: ${countLabel(round.scores[1], 'pair')}`);
    const board = grid('bonus-grid bonus-memory glass-card', 4);
    const canFlip = round.winner === null && round.turn === player && round.revealed.length < 2;
    round.faces.forEach((face, index) => {
        const [shape, label, tone] = face === null ? ['✧', 'face down', 'back'] : faces[face];
        const matched = round.matched[index] !== null;
        const card = moveButton(`card-${index}`, shape, `Card ${index + 1}, ${label}${matched ? ', matched' : ''}`,
            canFlip && face === null, () => move('flip', { index }));
        card.className = `bonus-tile memory-${tone}${matched ? ' is-matched' : ''}`;
        board.append(card);
    });
    wrapper.append(board);
    if (round.revealed.length === 2 && round.turn === player && round.winner === null) {
        const cover = moveButton('cover', 'Turn cards back', 'Turn cards back and continue', true, () => move('cover'));
        cover.className = 'btn btn-secondary';
        wrapper.append(cover);
    }
    return wrapper;
}

function slideBoard(round, player, move) {
    const other = round.moves.length === 2 ? ` · Friend: ${countLabel(round.moves[1 - player], 'move')}` : '';
    const wrapper = panel(`${countLabel(round.moves[player], 'move')}${other}`);
    const board = grid('bonus-grid bonus-slide glass-card', round.size);
    const empty = round.board.indexOf(0);
    round.board.forEach((number, index) => {
        if (number === 0) {
            const space = makeText('span', '');
            space.className = 'bonus-tile slide-empty';
            space.setAttribute('aria-label', 'Empty space');
            board.append(space);
            return;
        }
        const tile = moveButton(`tile-${number}`, String(number), `Tile ${number}`,
            round.winner === null && adjacent(index, empty, round.size),
            () => move('slide', { index, moves: round.moves[player], roundId: round.id }));
        tile.className = 'bonus-tile slide-number';
        if (number === index + 1) tile.classList.add('is-placed');
        board.append(tile);
    });
    wrapper.append(board);
    return wrapper;
}

function tokenBoard(round, player, move) {
    const wrapper = panel(`${round.remaining} of 21 tokens left`);
    const board = grid('bonus-grid bonus-tokens glass-card', 7);
    board.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < 21; index++) {
        const token = makeText('span', '');
        token.className = index < round.remaining ? 'bonus-token' : 'bonus-token token-spent';
        board.append(token);
    }
    const choices = document.createElement('div');
    choices.className = 'bonus-actions';
    for (const count of [1, 2, 3]) {
        const label = `Take ${count}`;
        const take = moveButton(`take-${count}`, label, `${label} ${count === 1 ? 'token' : 'tokens'}`,
            round.winner === null && round.turn === player && round.remaining >= count,
            () => move('take', { count }));
        take.className = 'btn btn-primary';
        choices.append(take);
    }
    wrapper.append(board, choices);
    if (round.last) {
        const { player, count } = round.last;
        wrapper.append(makeText('p', `Player ${player + 1} took ${count} ${count === 1 ? 'token' : 'tokens'}.`));
    }
    return wrapper;
}

const boards = {
    'memory-match': memoryBoard,
    'number-slide': slideBoard,
    'last-token': tokenBoard
};

export function bonusBoard(state, move) {
    return boards[state.game](state.round, state.player, move);
}

export function bonusHint(game, round) {
    if (game === 'memory-match') return round.revealed.length === 2 ? 'Different cards. Turn them back to continue.' : '';
    if (game === 'number-slide') return 'Slide a tile into the empty space.';
    return 'Choose how many tokens to take.';
}
