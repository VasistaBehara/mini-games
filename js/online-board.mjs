const symbols = ['X', 'O'];

function moveButton(key, text, label, enabled, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.dataset.moveKey = key;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-disabled', String(!enabled));
    button.onclick = () => { if (enabled) handler(); };
    return button;
}

function grid(className, columns) {
    const element = document.createElement('div');
    element.className = className;
    element.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
    return element;
}

const boards = {
    'tic-tac-toe'(state, move) {
        const { round, player } = state;
        const board = grid('ttt-board glass-card', 3);
        round.board.forEach((value, index) => {
            const symbol = value === null ? '' : symbols[value];
            const button = moveButton(`cell-${index}`, symbol, `Square ${index + 1}, ${symbol || 'empty'}`,
                round.winner === null && round.turn === player && value === null, () => move('place', { index }));
            button.classList.add('ttt-cell');
            if (symbol) button.classList.add(symbol.toLowerCase(), 'taken');
            if (round.winningLine.includes(index)) button.classList.add('winning');
            board.append(button);
        });
        return board;
    },
    bingo(state, move) {
        const { round, player } = state;
        const wrapper = document.createElement('div');
        const format = number => `${'BINGO'[Math.floor((number - 1) / 15)]}${number}`;
        const history = document.createElement('p');
        history.className = 'online-called';
        history.textContent = round.called.length ? `Called: ${round.called.map(format).join(', ')}` : 'No numbers called yet.';
        const call = moveButton('call', 'Call number', 'Call the next Bingo number',
            round.winner === null && round.turn === player && round.called.length < 75, () => move('call'));
        call.className = 'btn btn-primary';
        const board = grid('online-grid online-bingo', 5);
        for (const letter of 'BINGO') {
            const heading = document.createElement('strong');
            heading.textContent = letter;
            board.append(heading);
        }
        round.card.forEach((value, index) => {
            const marked = round.marked.includes(index);
            const button = moveButton(`bingo-${index}`, value ?? 'Free',
                `${value === null ? 'Free space' : format(value)}${marked ? ', marked' : ''}`,
                round.winner === null && !marked && round.called.includes(value),
                () => move('mark', { index }));
            if (marked) button.classList.add('online-winning');
            board.append(button);
        });
        wrapper.append(call, board, history);
        return wrapper;
    },
    'dots-and-boxes'(state, move) {
        const { round, player } = state;
        const wrapper = document.createElement('div');
        const scores = document.createElement('p');
        scores.textContent = `Player 1: ${round.scores[0]} · Player 2: ${round.scores[1]}`;
        const board = grid('online-dots', round.size * 2 + 1);
        board.style.gridTemplateColumns = `repeat(${round.size}, 1.25rem minmax(0, 1fr)) 1.25rem`;
        for (let row = 0; row <= round.size * 2; row++) {
            for (let column = 0; column <= round.size * 2; column++) {
                if (row % 2 !== column % 2) {
                    const horizontal = row % 2 === 0;
                    const axis = horizontal ? 'h' : 'v';
                    const index = Math.floor(row / 2) * (round.size + (horizontal ? 0 : 1)) + Math.floor(column / 2);
                    const owner = round[axis][index];
                    const button = moveButton(`${axis}-${index}`, '',
                        `${horizontal ? 'Horizontal' : 'Vertical'} edge ${index + 1}${owner === null ? '' : `, Player ${owner + 1}`}`,
                        round.winner === null && player === round.turn && owner === null,
                        () => move('edge', { axis, index }));
                    button.className = `online-edge online-edge-${axis}`;
                    if (owner !== null) button.classList.add(`online-player-${owner}`);
                    board.append(button);
                    continue;
                }
                const square = document.createElement('span');
                if (row % 2 === 0) {
                    square.className = 'online-dot';
                    square.setAttribute('aria-hidden', 'true');
                } else {
                    square.className = 'online-box';
                    const owner = round.boxes[Math.floor(row / 2) * round.size + Math.floor(column / 2)];
                    if (owner !== null) {
                        square.textContent = owner + 1;
                        square.classList.add(`online-player-${owner}`);
                    }
                }
                board.append(square);
            }
        }
        wrapper.append(scores, board);
        return wrapper;
    }
};

export function renderBoard(container, state, move) {
    const focused = document.activeElement?.dataset.moveKey;
    const board = boards[state.game](state, move);
    if (state.game === 'tic-tac-toe') {
        const previousCells = container.querySelectorAll('.ttt-cell');
        board.querySelectorAll('.ttt-cell').forEach((cell, index) => {
            if (cell.textContent && previousCells[index]?.textContent === '') cell.classList.add('animate');
        });
    }
    container.replaceChildren(board);
    if (focused) {
        const button = [...container.querySelectorAll('button')].find(item => item.dataset.moveKey === focused);
        button?.focus({ preventScroll: true });
    }
}

export function describeRound(state) {
    const { player, round, game } = state;
    if (round.winner === 'draw') return 'This round is a draw.';
    if (round.winner !== null) return round.winner === player ? 'You won this round!' : 'Your friend won this round.';
    if (game === 'bingo') {
        if (round.called.length === 75) return 'All numbers have been called. Mark your remaining numbers.';
        const call = round.turn === player ? 'Your turn to call a number.' : 'Your friend calls next.';
        return `${call} You can mark any number already called.`;
    }
    const mark = game === 'tic-tac-toe' ? `You play ${symbols[player]}. ` : '';
    return `${mark}${round.turn === player ? 'Your turn.' : 'Your friend’s turn.'}`;
}
