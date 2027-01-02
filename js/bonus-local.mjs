import { replaceBoard } from './board-ui.mjs';
import { bonusBoard, bonusHint, countLabel } from './bonus-boards.mjs';
import { bonusGames, bonusView, chooseTokenMove, createBonusRound, isBonusGame, playBonusMove } from './bonus-rules.mjs';

const game = new URLSearchParams(location.search).get('game') ?? 'memory-match';
const title = document.getElementById('bonus-title');
const board = document.getElementById('bonus-board');
const status = document.getElementById('bonus-status');
const settings = document.getElementById('bonus-mode');
const restart = document.getElementById('bonus-restart');
const online = document.getElementById('bonus-online');
let round;
let aiTimer;

if (isBonusGame(game)) {
    const info = bonusGames[game];
    title.textContent = info.name;
    document.title = `${info.name} | Mini Games Arcade`;
    document.getElementById('bonus-instructions').textContent = info.instructions;
    online.href = `multiplayer.html?game=${game}`;
    online.hidden = false;
    for (const [id, label] of info.options) settings.add(new Option(label, id));
    document.getElementById('bonus-mode-label').textContent = game === 'number-slide' ? 'Board size' : 'Mode';
    settings.onchange = restartRound;
    restart.onclick = restartRound;
    restartRound();
} else {
    title.textContent = 'Game not found';
    document.getElementById('bonus-controls').hidden = true;
}

function restartRound() {
    clearTimeout(aiTimer);
    round = createBonusRound(game, {
        players: game === 'number-slide' || settings.value === 'solo' ? 1 : 2,
        size: settings.value === '4' ? 4 : 3
    });
    render();
}

function render() {
    const aiTurn = game === 'last-token' && settings.value === 'ai' && round.turn === 1;
    const player = aiTurn ? 0 : (round.turn ?? 0);
    const view = bonusView(game, round, player);
    if (round.winner === 'draw') status.textContent = 'Draw! Both players found four pairs.';
    else if (round.winner !== null) {
        if (game === 'number-slide') status.textContent = `Solved in ${countLabel(round.moves[0], 'move')}!`;
        else if (settings.value === 'solo') status.textContent = `All pairs found in ${countLabel(round.attempts, 'attempt')}!`;
        else if (settings.value === 'ai') {
            status.textContent = `${round.winner === 0 ? 'You won!' : 'The AI won.'} A useful strategy is to leave a multiple of four whenever you can.`;
        } else status.textContent = `Player ${round.winner + 1} wins!`;
    } else if (aiTurn) status.textContent = 'The AI is choosing.';
    else {
        const turn = settings.value === '2p' ? `Player ${player + 1}’s turn. ` : '';
        status.textContent = `${turn}${bonusHint(game, view) || 'Find a matching pair.'}`;
    }
    replaceBoard(board, bonusBoard({ game, round: view, player }, (kind, fields) => {
        const problem = playBonusMove(game, round, player, { kind, ...fields });
        if (problem) status.textContent = problem;
        else render();
    }));
    if (aiTurn && round.winner === null) {
        aiTimer = setTimeout(() => {
            playBonusMove(game, round, 1, { kind: 'take', count: chooseTokenMove(round.remaining) });
            render();
        }, 375);
    }
}
