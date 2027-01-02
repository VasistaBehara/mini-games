import { games, isGame } from './arcade-games.mjs';
import { describeRound, renderBoard } from './online-board.mjs';

const find = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const game = isGame(params.get('game')) ? params.get('game') : '';
const initialCode = (params.get('room') ?? '').toUpperCase();
const validCode = /^[A-HJ-NP-Z2-9]{7}$/;
const playerKey = 'mini-games-room';
const entry = find('online-entry');
const roomPanel = find('online-room');
const notice = find('online-notice');
const roomGame = find('room-game');
const start = find('start-round');
const roundPanel = find('round-panel');
let apiBase;
let room;
let token;
let busy = false;
let connected = false;
let pollTimer;
let liveAvailable = false;
let liveSocket;
let liveReady = false;
let retryLiveAfter = 0;

function tell(message) {
    notice.textContent = message;
}

function makeOptions(select, prompt) {
    select.replaceChildren(new Option(prompt, ''));
    for (const [id, name] of Object.entries(games)) select.add(new Option(name, id));
}
makeOptions(find('initial-game'), 'Pick in the lobby');
makeOptions(roomGame, 'Choose a game');
find('initial-game').value = game;
if (validCode.test(initialCode)) find('room-code').value = initialCode;
if (game) find('online-title').textContent = `${games[game]} online`;

async function request(path, { method = 'GET', body, session = token } = {}) {
    const headers = { Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (session) headers.Authorization = `Bearer ${session}`;
    const response = await fetch(`${apiBase}${path}`, {
        method, headers, body: body && JSON.stringify(body), cache: 'no-store',
        signal: AbortSignal.timeout(10000)
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
        throw new Error('The room server is unavailable. Try again shortly.');
    }
    const result = await response.json();
    if (response.ok) return result;
    const error = new Error(result.error ?? 'The room server is unavailable.');
    error.status = response.status;
    throw error;
}

function roomPath(code) {
    return `/rooms/${code}`;
}

function render(state) {
    if (room?.version > state.version) return;
    const isHost = state.player === state.host;
    const changed = room?.version !== state.version;
    room = state;
    find('active-code').textContent = state.code;
    find('room-seats').textContent = `${state.seats.filter(Boolean).length} of 2 players · You are Player ${state.player + 1}${isHost ? ' (host)' : ''}`;
    find('room-lobby').hidden = Boolean(state.round);
    if (changed) roomGame.value = state.game ?? '';
    roomGame.disabled = !isHost;
    start.hidden = !isHost;
    start.disabled = !state.game || !state.seats.every(Boolean);
    roundPanel.hidden = !state.round;
    if (!state.round) return;
    find('round-heading').textContent = games[state.game];
    const roundStatus = describeRound(state);
    const status = find('round-status');
    if (status.textContent !== roundStatus) status.textContent = roundStatus;
    find('rematch').hidden = !isHost || state.round.winner === null;
    find('return-lobby').hidden = !isHost;
    if (changed) renderBoard(find('round-board'), state, (kind, data) => act('move', { kind, ...data }));
}

function saveSession(value) {
    try {
        if (value) sessionStorage.setItem(playerKey, JSON.stringify(value));
        else sessionStorage.removeItem(playerKey);
    } catch {
        // The room still works when browser storage is unavailable.
    }
}

function savedSession() {
    try {
        return JSON.parse(sessionStorage.getItem(playerKey));
    } catch {
        return null;
    }
}

function setRoomUrl(code) {
    const url = new URL(location.href);
    url.search = new URLSearchParams(code ? { room: code } : (game ? { game } : {})).toString();
    url.hash = '';
    history.replaceState(null, '', url);
    return url.href;
}

function enter(result) {
    room = null;
    token = result.token;
    connected = true;
    saveSession({ code: result.state.code, token });
    find('invite-url').value = setRoomUrl(result.state.code);
    entry.hidden = true;
    roomPanel.hidden = false;
    tell('');
    render(result.state);
    find('room-heading').focus();
    connectLive();
    schedulePoll();
}

function exit(message) {
    clearTimeout(pollTimer);
    const previousSocket = liveSocket;
    liveSocket = null;
    liveReady = false;
    retryLiveAfter = 0;
    previousSocket?.close();
    room = null;
    token = null;
    connected = false;
    saveSession(null);
    setRoomUrl('');
    roomPanel.hidden = true;
    entry.hidden = false;
    find('room-code').value = '';
    tell(message);
    find('room-code').focus();
}

function connectLive() {
    if (!room || !liveAvailable || liveSocket || Date.now() < retryLiveAfter) return;
    const url = new URL(`${apiBase}${roomPath(room.code)}/live`);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    const session = token;
    liveSocket = socket;
    const handshake = setTimeout(() => { if (!liveReady) socket.close(); }, 6000);

    socket.onopen = () => {
        if (liveSocket === socket) socket.send(session);
    };
    socket.onmessage = event => {
        if (liveSocket !== socket) return;
        try {
            const state = JSON.parse(event.data);
            if (state.code !== room?.code || !Number.isInteger(state.version)) return;
            clearTimeout(handshake);
            clearTimeout(pollTimer);
            if (!connected) tell('Connection restored.');
            connected = true;
            liveReady = true;
            render(state);
        } catch {
            socket.close();
        }
    };
    socket.onclose = () => {
        clearTimeout(handshake);
        if (liveSocket !== socket) return;
        liveSocket = null;
        liveReady = false;
        retryLiveAfter = Date.now() + 5000;
        schedulePoll();
    };
}

function schedulePoll() {
    clearTimeout(pollTimer);
    if (room && !liveReady) pollTimer = setTimeout(poll, 1500);
}

async function poll() {
    if (!room || busy || liveReady) return schedulePoll();
    const before = token;
    try {
        const state = await request(roomPath(room.code));
        if (before !== token) return;
        if (!connected) tell('Connection restored.');
        connected = true;
        render(state);
        connectLive();
    } catch (error) {
        if (before !== token) return;
        if ([401, 404].includes(error.status)) exit(error.message);
        else if (connected) {
            connected = false;
            tell('Connection lost. Reconnecting…');
        }
    } finally {
        schedulePoll();
    }
}

async function act(type, fields = {}) {
    if (!room || busy) return;
    busy = true;
    try {
        const next = await request(`${roomPath(room.code)}/actions`, {
            method: 'POST', body: { type, version: room.version, ...fields }
        });
        if (type === 'leave') exit('You left the room.');
        else {
            tell('');
            render(next);
        }
    } catch (error) {
        if ([401, 404].includes(error.status)) {
            exit(error.message);
            return;
        }
        tell(error.message);
        roomGame.value = room.game ?? '';
    } finally {
        busy = false;
        schedulePoll();
    }
}

async function submit(form, path, body) {
    if (busy || !apiBase) return;
    const button = form.querySelector('button');
    busy = true;
    button.disabled = true;
    try {
        enter(await request(path, { method: 'POST', body }));
    } catch (error) {
        tell(error.message);
    } finally {
        busy = false;
        button.disabled = false;
    }
}

find('create-room').onsubmit = event => {
    event.preventDefault();
    submit(event.currentTarget, '/rooms', { game: find('initial-game').value });
};
find('join-room').onsubmit = event => {
    event.preventDefault();
    const code = find('room-code').value.trim().toUpperCase();
    if (!validCode.test(code)) return tell('Enter the seven-character room code.');
    submit(event.currentTarget, `${roomPath(code)}/join`, { game });
};
roomGame.onchange = () => act('select', { game: roomGame.value });
start.onclick = find('rematch').onclick = () => act('start');
find('return-lobby').onclick = () => act('lobby');
find('leave-room').onclick = () => act('leave');

find('copy-invite').onclick = async () => {
    const invite = find('invite-url');
    try {
        await navigator.clipboard.writeText(invite.value);
        tell('Invite copied.');
    } catch {
        invite.focus();
        invite.select();
        tell('Select and copy the invite link.');
    }
};

async function waitForRoomServer() {
    tell('Connecting to the room server. It may take a minute if it was idle.');
    const deadline = Date.now() + 75000;
    while (Date.now() < deadline) {
        try {
            const health = await request('/health');
            if (health.ok) {
                liveAvailable = health.live === true && typeof WebSocket !== 'undefined';
                tell('');
                return true;
            }
        } catch {
            // Wait for a sleeping service to start without creating duplicate rooms.
        }
        await new Promise(resolve => setTimeout(resolve, 3000));
    }
    tell('The room server is unavailable. Reload this page to try again.');
    return false;
}

async function initialize() {
    try {
        const response = await fetch('./multiplayer-config.json', { cache: 'no-store' });
        const config = await response.json();
        if (typeof config.apiBase !== 'string' || !config.apiBase) throw new Error();
        const url = new URL(config.apiBase, location.origin);
        const loopback = ['localhost', '127.0.0.1', '[::1]'];
        const localPreview = loopback.includes(url.hostname) && loopback.includes(location.hostname);
        if (url.username || url.password || url.search || url.hash ||
            (!localPreview && url.protocol !== 'https:' && url.origin !== location.origin)) throw new Error();
        apiBase = url.href.replace(/\/$/, '');
    } catch {
        tell('Online rooms are unavailable on this deployment. You can still play local games from the arcade.');
        return;
    }
    if (new URL(apiBase).origin !== location.origin && !(await waitForRoomServer())) return;
    for (const button of entry.querySelectorAll('button')) button.disabled = false;
    const saved = savedSession();
    if (validCode.test(initialCode) && saved?.code === initialCode && /^[a-f\d]{64}$/.test(saved.token)) {
        try {
            busy = true;
            const state = await request(roomPath(initialCode), { session: saved.token });
            enter({ state, token: saved.token });
        } catch (error) {
            if ([401, 404].includes(error.status)) saveSession(null);
            tell(error.message);
        } finally {
            busy = false;
        }
    }
}
initialize();
