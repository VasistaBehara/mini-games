import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createArcadeServer } from './index.mjs';
import { adjacent, bonusView, chooseTokenMove, createBonusRound, isSolved, playBonusMove } from '../js/bonus-rules.mjs';

async function fixture(t) {
    const server = createArcadeServer('https://vasistabehara.github.io');
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    const origin = `http://127.0.0.1:${server.address().port}`;

    async function api(path, { data, token, status = 200, headers = {} } = {}) {
        const requestHeaders = new Headers(headers);
        if (token) requestHeaders.set('Authorization', `Bearer ${token}`);
        if (data) requestHeaders.set('Content-Type', 'application/json');
        const response = await fetch(`${origin}/api${path}`, {
            method: data ? 'POST' : 'GET', headers: requestHeaders,
            body: data && JSON.stringify(data)
        });
        const result = await response.json();
        assert.equal(response.status, status, JSON.stringify(result));
        return result;
    }
    return { origin, api };
}

const roomPath = host => `/rooms/${host.state.code}`;
const act = (api, host, player, version, data, status) =>
    api(`${roomPath(host)}/actions`, { data: { ...data, version }, token: player.token, status });
const join = (api, host, game, status) => api(`${roomPath(host)}/join`, { data: { game }, status });

test('room-first play synchronizes two clients, rejects invalid moves, and allows a rematch', async t => {
    const { api } = await fixture(t);
    const host = await api('/rooms', { data: {}, status: 201 });
    assert.equal(host.state.game, null);
    await api(roomPath(host), { status: 401 });
    const guest = await join(api, host);
    assert.notEqual(host.token, guest.token);
    assert.equal(guest.state.player, 1);
    await join(api, host, null, 409);
    await act(api, host, guest, guest.state.version, { type: 'select', game: 'bingo' }, 403);
    let state = await act(api, host, host, guest.state.version, { type: 'select', game: 'tic-tac-toe' });
    state = await act(api, host, host, state.version, { type: 'start' });
    await act(api, host, guest, state.version, { type: 'move', kind: 'place', index: 0 }, 422);
    await act(api, host, host, state.version - 1, { type: 'move', kind: 'place', index: 0 }, 409);
    for (const [seat, index] of [[host, 0], [guest, 3], [host, 1], [guest, 4], [host, 2]]) {
        state = await act(api, host, seat, state.version, { type: 'move', kind: 'place', index });
    }
    assert.equal(state.round.winner, 0);
    const guestView = await api(roomPath(host), { token: guest.token });
    assert.deepEqual(guestView.round.board, [0, 0, 0, 1, 1, null, null, null, null]);
    assert.deepEqual(guestView.round.winningLine, [0, 1, 2]);
    state = await act(api, host, host, state.version, { type: 'start' });
    assert.equal(state.round.turn, 1);
    const resumed = await api(`${roomPath(host)}/join`, { token: guest.token, data: {} });
    assert.equal(resumed.token, guest.token);
});

test('game-first join enforces game selection and Bingo hides opponent cards and draws', async t => {
    const { api } = await fixture(t);
    const host = await api('/rooms', { data: { game: 'bingo' }, status: 201 });
    await join(api, host, 'tic-tac-toe', 409);
    const guest = await join(api, host, 'bingo');
    let state = await act(api, host, host, guest.state.version, { type: 'start' });
    const guestView = await api(roomPath(host), { token: guest.token });
    assert.equal(state.round.card.length, 25);
    assert.equal(guestView.round.card.length, 25);
    for (const view of [state, guestView]) {
        assert.equal(Object.hasOwn(view.round, 'cards'), false);
        assert.equal(Object.hasOwn(view.round, 'deck'), false);
        assert.equal(Object.hasOwn(view, 'token'), false);
        assert.deepEqual(view.round.marked, [12]);
    }
    await act(api, host, host, state.version, { type: 'move', kind: 'mark', index: 0 }, 422);
    await act(api, host, guest, state.version, { type: 'move', kind: 'call' }, 422);
    for (let draws = 0; state.round.winner === null && draws < 75; draws++) {
        const caller = state.round.turn === 0 ? host : guest;
        await act(api, host, caller, state.version, { type: 'move', kind: 'call' });
        state = await api(roomPath(host), { token: host.token });
        const index = state.round.card.indexOf(state.round.called.at(-1));
        if (index !== -1) state = await act(api, host, host, state.version, { type: 'move', kind: 'mark', index });
    }
    assert.equal(state.round.winner, 0);
    assert.equal(new Set(state.round.called).size, state.round.called.length);
    state = await act(api, host, host, state.version, { type: 'lobby' });
    state = await act(api, host, host, state.version, { type: 'select', game: 'tic-tac-toe' });
    assert.equal(state.game, 'tic-tac-toe');
    assert.equal(state.round, null);
});

test('Dots & Boxes awards the box and extra turn, then transfers the lobby when the host leaves', async t => {
    const { api } = await fixture(t);
    const host = await api('/rooms', { data: {}, status: 201 });
    const guest = await join(api, host, 'dots-and-boxes');
    let state = await act(api, host, host, guest.state.version, { type: 'start' });
    for (const [seat, axis, index] of [[host, 'h', 0], [guest, 'v', 0], [host, 'h', 3], [guest, 'v', 1]]) {
        state = await act(api, host, seat, state.version, { type: 'move', kind: 'edge', axis, index });
    }
    assert.equal(state.round.boxes[0], 1);
    assert.deepEqual(state.round.scores, [0, 1]);
    assert.equal(state.round.turn, 1);
    await act(api, host, guest, state.version, { type: 'move', kind: 'edge', axis: 'v', index: 1 }, 422);
    await act(api, host, host, state.version, { type: 'leave' });
    await api(roomPath(host), { token: host.token, status: 401 });
    const remaining = await api(roomPath(host), { token: guest.token });
    assert.equal(remaining.host, 1);
    assert.equal(remaining.round, null);
    const replacement = await join(api, host);
    assert.equal(replacement.state.player, 0);
    state = await act(api, host, guest, replacement.state.version, { type: 'start' });
    assert.equal(state.round.turn, 1);
});

test('preview serves the Pages base path and limits cross-origin API access', async t => {
    const { api, origin } = await fixture(t);
    const config = await fetch(`${origin}/mini-games/multiplayer-config.json`).then(response => response.json());
    assert.equal(config.apiBase, '/api');
    for (const path of ['', 'multiplayer.html', 'css/multiplayer.css', 'js/multiplayer.mjs']) {
        assert.equal((await fetch(`${origin}/mini-games/${path}`)).status, 200);
    }
    for (const path of ['server/index.mjs', 'package.json']) {
        assert.equal((await fetch(`${origin}/mini-games/${path}`)).status, 404);
    }
    assert.deepEqual(await api('/health', { headers: { Origin: 'https://vasistabehara.github.io' } }), { ok: true });
    await api('/health', { status: 403, headers: { Origin: 'https://example.org' } });
    await api('/rooms', { data: {}, status: 403, headers: { Origin: 'https://example.org' } });
    await api('/rooms', { data: {}, status: 201, headers: { Origin: 'https://vasistabehara.github.io' } });
});


test('Memory Match hides unflipped cards and awards a second turn for a pair', () => {
    const round = createBonusRound('memory-match', { random: upper => upper - 1 });
    assert.deepEqual(bonusView('memory-match', round, 1).faces, Array(16).fill(null));
    assert.ok(playBonusMove('memory-match', round, 1, { kind: 'flip', index: 0 }));
    assert.equal(playBonusMove('memory-match', round, 0, { kind: 'flip', index: 0 }), undefined);
    assert.equal(bonusView('memory-match', round, 1).faces[0], 0);
    assert.equal(bonusView('memory-match', round, 1).faces[8], null);
    playBonusMove('memory-match', round, 0, { kind: 'flip', index: 8 });
    assert.equal(round.turn, 0);
    assert.deepEqual(round.scores, [1, 0]);
    playBonusMove('memory-match', round, 0, { kind: 'flip', index: 1 });
    playBonusMove('memory-match', round, 0, { kind: 'flip', index: 2 });
    assert.deepEqual(round.revealed, [1, 2]);
    assert.ok(playBonusMove('memory-match', round, 0, { kind: 'flip', index: 3 }));
    playBonusMove('memory-match', round, 0, { kind: 'cover' });
    assert.equal(round.turn, 1);
    assert.equal(bonusView('memory-match', round, 1).faces[1], null);
});

test('Number Slide produces solvable nontrivial layouts for both sizes', () => {
    for (const size of [3, 4]) {
        for (let trial = 0; trial < 15; trial++) {
            const round = createBonusRound('number-slide', { size, players: 1 });
            const board = round.boards[0];
            assert.equal(new Set(board).size, size * size);
            assert.equal(isSolved(board), false);
            const tiles = board.filter(Boolean);
            const inversions = tiles.reduce((count, n, index) =>
                count + tiles.slice(index + 1).filter(other => other < n).length, 0);
            const rowFromBottom = size - Math.floor(board.indexOf(0) / size);
            assert.equal((inversions + (size % 2 === 0 ? rowFromBottom : 0)) % 2, size % 2 === 0 ? 1 : 0);
        }
    }
    const finish = { size: 3, boards: [[1, 2, 3, 4, 5, 6, 7, 0, 8]], moves: [0], winner: null };
    assert.ok(playBonusMove('number-slide', finish, 0, { kind: 'slide', index: 0, moves: 0 }));
    assert.equal(playBonusMove('number-slide', finish, 0, { kind: 'slide', index: 8, moves: 0 }), undefined);
    assert.equal(finish.winner, 0);
    assert.equal(finish.moves[0], 1);
});

test('Number Slide race lets both seats move on their own boards at the same time', async t => {
    const { api } = await fixture(t);
    const host = await api('/rooms', { data: { game: 'number-slide' }, status: 201 });
    const guest = await join(api, host, 'number-slide');
    const started = await act(api, host, host, guest.state.version, { type: 'start' });
    const guestStart = await api(roomPath(host), { token: guest.token });
    assert.deepEqual(started.round.board, guestStart.round.board);
    assert.equal(Object.hasOwn(guestStart.round, 'boards'), false);
    const blank = started.round.board.indexOf(0);
    const targets = started.round.board.map((_, index) => index).filter(index => adjacent(index, blank, 3));
    const [hostMove, guestMove] = targets.map(index => ({
        type: 'move', kind: 'slide', index, roundId: started.round.id, moves: 0
    }));
    await Promise.all([
        act(api, host, host, started.version, hostMove),
        act(api, host, guest, started.version, guestMove)
    ]);
    const hostView = await api(roomPath(host), { token: host.token });
    const guestView = await api(roomPath(host), { token: guest.token });
    assert.deepEqual(hostView.round.moves, [1, 1]);
    assert.notDeepEqual(hostView.round.board, guestView.round.board);
    await act(api, host, host, hostView.version, hostMove, 422);
    await act(api, host, guest, guestView.version, { ...guestMove, moves: 1, roundId: -1 }, 409);
});

test('Last Token enforces the take limit, turn order, and last-token winner', () => {
    const round = createBonusRound('last-token');
    assert.ok(playBonusMove('last-token', round, 1, { kind: 'take', count: 1 }));
    assert.ok(playBonusMove('last-token', round, 0, { kind: 'take', count: 4 }));
    let player = 0;
    while (round.winner === null) {
        const count = player === 0 ? chooseTokenMove(round.remaining) : Math.min(2, round.remaining);
        assert.equal(playBonusMove('last-token', round, player, { kind: 'take', count }), undefined);
        player = 1 - player;
    }
    assert.equal(round.remaining, 0);
    assert.equal(round.winner, 0);
});
