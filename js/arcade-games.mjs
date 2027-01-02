import { bonusGames } from './bonus-rules.mjs';

export const games = Object.freeze({
    'tic-tac-toe': 'Tic-Tac-Toe',
    bingo: 'Bingo',
    'dots-and-boxes': 'Dots & Boxes',
    ...Object.fromEntries(Object.entries(bonusGames).map(([id, game]) => [id, game.name]))
});

export function isGame(id) {
    return typeof id === 'string' && Object.hasOwn(games, id);
}
