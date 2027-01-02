export const games = Object.freeze({
    'tic-tac-toe': 'Tic-Tac-Toe',
    bingo: 'Bingo',
    'dots-and-boxes': 'Dots & Boxes'
});

export function isGame(id) {
    return typeof id === 'string' && Object.hasOwn(games, id);
}
