import { randomInt } from 'node:crypto';
import { bonusView, createBonusRound, isBonusGame, playBonusMove } from '../js/bonus-rules.mjs';

export class RoomError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function invalid(message) {
    throw new RoomError(422, message);
}

const ticLines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6],
    [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]
];
const bingoLines = [
    ...Array.from({ length: 5 }, (_, row) => Array.from({ length: 5 }, (_, column) => row * 5 + column)),
    ...Array.from({ length: 5 }, (_, column) => Array.from({ length: 5 }, (_, row) => row * 5 + column)),
    [0, 6, 12, 18, 24], [4, 8, 12, 16, 20], [0, 4, 20, 24]
];

function numbers(length, start = 0) {
    return Array.from({ length }, (_, index) => start + index);
}

function shuffle(values) {
    for (let index = values.length - 1; index > 0; index--) {
        const other = randomInt(index + 1);
        [values[index], values[other]] = [values[other], values[index]];
    }
    return values;
}

function bingoCard() {
    const columns = numbers(5).map(column => shuffle(numbers(15, column * 15 + 1)).slice(0, 5));
    return numbers(25).map(index => index === 12 ? null : columns[index % 5][Math.floor(index / 5)]);
}

function indexIn(index, values) {
    return Number.isInteger(index) && index >= 0 && index < values.length;
}

function needsTurn(round, player) {
    if (round.turn !== player) invalid('Wait for your turn.');
}

export function boxEdges(size, box) {
    const row = Math.floor(box / size);
    const column = box % size;
    const bottom = (row + 1) * size + column;
    const right = row * (size + 1) + column + 1;
    return [bottom - size, bottom, right - 1, right];
}

const rules = {
    'tic-tac-toe': {
        create(first) {
            return { board: Array(9).fill(null), turn: first, winner: null, winningLine: [] };
        },
        play(round, player, move) {
            needsTurn(round, player);
            if (move.kind !== 'place' || !indexIn(move.index, round.board) || round.board[move.index] !== null) {
                invalid('Choose an empty square.');
            }
            round.board[move.index] = player;
            round.winningLine = ticLines.find(line => line.every(index => round.board[index] === player)) ?? [];
            if (round.winningLine.length) round.winner = player;
            else if (round.board.every(cell => cell !== null)) round.winner = 'draw';
            round.turn = 1 - player;
        }
    },
    bingo: {
        create(first) {
            return {
                cards: [bingoCard(), bingoCard()], marks: [[12], [12]],
                deck: shuffle(numbers(75, 1)), called: [], turn: first, winner: null
            };
        },
        play(round, player, move) {
            if (move.kind === 'call') {
                needsTurn(round, player);
                if (!round.deck.length) invalid('All numbers have been called.');
                round.called.push(round.deck.pop());
                round.turn = 1 - player;
                return;
            }
            const card = round.cards[player];
            const marks = round.marks[player];
            if (move.kind !== 'mark' || !indexIn(move.index, card) || marks.includes(move.index) ||
                !round.called.includes(card[move.index])) invalid('Choose an unmarked number that has been called.');
            marks.push(move.index);
            if (bingoLines.some(line => line.every(index => marks.includes(index)))) round.winner = player;
        },
        view(round, player) {
            const { called, turn, winner } = round;
            return { called, turn, winner, card: round.cards[player], marked: round.marks[player] };
        }
    },
    'dots-and-boxes': {
        create(first) {
            const size = 3;
            return {
                size, h: Array(size * (size + 1)).fill(null), v: Array(size * (size + 1)).fill(null),
                boxes: Array(size * size).fill(null), scores: [0, 0], turn: first, winner: null
            };
        },
        play(round, player, move) {
            needsTurn(round, player);
            if (move.kind !== 'edge' || !['h', 'v'].includes(move.axis) ||
                !indexIn(move.index, round[move.axis]) || round[move.axis][move.index] !== null) {
                invalid('Choose an undrawn edge.');
            }
            round[move.axis][move.index] = player;
            let gained = 0;
            for (let box = 0; box < round.boxes.length; box++) {
                if (round.boxes[box] !== null) continue;
                const [top, bottom, left, right] = boxEdges(round.size, box);
                if ([round.h[top], round.h[bottom], round.v[left], round.v[right]].every(edge => edge !== null)) {
                    round.boxes[box] = player;
                    gained++;
                }
            }
            round.scores[player] += gained;
            if (round.boxes.every(box => box !== null)) {
                round.winner = round.scores[0] === round.scores[1] ? 'draw' :
                    (round.scores[0] > round.scores[1] ? 0 : 1);
            } else if (!gained) round.turn = 1 - player;
        }
    }
};

export function newRound(game, first) {
    if (isBonusGame(game)) return createBonusRound(game, { first, random: randomInt });
    return rules[game].create(first);
}

export function playMove(game, round, player, move) {
    if (round.winner !== null) invalid('This round has ended.');
    if (isBonusGame(game)) {
        const error = playBonusMove(game, round, player, move);
        if (error) invalid(error);
    } else rules[game].play(round, player, move);
}

export function viewRound(game, round, player) {
    if (!round) return null;
    if (isBonusGame(game)) return bonusView(game, round, player);
    // Private games provide an explicit view for each seat.
    return rules[game].view ? rules[game].view(round, player) : round;
}
