import { randomBytes, randomInt } from 'node:crypto';
import { isGame } from '../js/arcade-games.mjs';
import { newRound, playMove, RoomError, viewRound } from './game-rules.mjs';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const codePattern = /^[A-HJ-NP-Z2-9]{7}$/;
export const sessionPattern = /^[a-f\d]{64}$/;
export const roomLifetime = 2 * 60 * 60 * 1000;

export function newCode() {
    return Array.from({ length: 7 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

function newPlayer() {
    return randomBytes(32).toString('hex');
}

function requestedGame(input) {
    if (input === null || input === undefined || input === '') return null;
    if (!isGame(input)) throw new RoomError(422, 'Choose a game from the arcade.');
    return input;
}

export function newRoom(code, game) {
    return {
        code, seats: [newPlayer(), null], host: 0, game: requestedGame(game),
        round: null, version: 1, nextFirst: 0, touched: Date.now()
    };
}

export function isExpired(room) {
    return Boolean(room && Date.now() - room.touched >= roomLifetime);
}

export function currentRoom(room) {
    if (!room || isExpired(room)) {
        throw new RoomError(404, 'Room not found or expired. Check the code or create a new room.');
    }
    return room;
}

export function stateFor(room, token) {
    if (!token || !room.seats.includes(token)) throw new RoomError(401, 'Rejoin the room with its invite code.');
    const player = room.seats.indexOf(token);
    return structuredClone({
        code: room.code, version: room.version, host: room.host, player,
        seats: room.seats.map(Boolean), game: room.game,
        round: viewRound(room.game, room.round, player)
    });
}

export function joinRoom(room, token, game) {
    const selected = requestedGame(game);
    if (token && room.seats.includes(token)) return { token, state: stateFor(room, token) };
    if (selected && room.game && selected !== room.game) {
        throw new RoomError(409, 'This room is set to a different game. Open the room invite or join without a game preselected.');
    }
    const available = room.seats.indexOf(null);
    if (available === -1) throw new RoomError(409, 'This room already has two players.');
    const newcomer = newPlayer();
    room.seats[available] = newcomer;
    if (selected && !room.game) room.game = selected;
    room.version++;
    room.touched = Date.now();
    return { token: newcomer, state: stateFor(room, newcomer) };
}

export function actInRoom(room, token, action) {
    const { player } = stateFor(room, token);
    if (action.type === 'leave') {
        room.seats[player] = null;
        const remaining = room.seats.findIndex(Boolean);
        if (remaining !== -1) {
            room.host = remaining;
            room.round = null;
            room.nextFirst = remaining;
            room.version++;
        }
        room.touched = Date.now();
        return null;
    }
    if (action.type === 'move' && room.game === 'number-slide' && room.round) {
        if (action.roundId !== room.round.id) throw new RoomError(409, 'This race has ended. Review the current round.');
    } else if (action.version !== room.version) {
        throw new RoomError(409, 'The room changed. Review the latest board and try again.');
    }
    if (['select', 'start', 'lobby'].includes(action.type)) {
        if (player !== room.host) throw new RoomError(403, 'The host manages the game and starts rounds.');
        if (action.type === 'select') {
            if (room.round) throw new RoomError(409, 'Return to the lobby before switching games.');
            room.game = requestedGame(action.game);
        } else if (action.type === 'lobby') room.round = null;
        else {
            if (!room.game || room.seats.includes(null)) throw new RoomError(409, 'Select a game and wait for two players.');
            if (room.round && room.round.winner === null) throw new RoomError(409, 'The current round is still in progress.');
            room.round = newRound(room.game, room.nextFirst);
            if (room.game === 'number-slide') room.round.id = room.version + 1;
            room.nextFirst = 1 - room.nextFirst;
        }
    } else if (action.type === 'move' && room.round) playMove(room.game, room.round, player, action);
    else throw new RoomError(422, 'That action is unavailable.');
    room.version++;
    room.touched = Date.now();
    return stateFor(room, token);
}

export function createRooms() {
    const rooms = new Map();
    return {
        create(game) {
            for (const [code, room] of rooms) if (isExpired(room)) rooms.delete(code);
            if (rooms.size >= 300) throw new RoomError(503, 'The arcade is full. Try again shortly.');
            let code = newCode();
            while (rooms.has(code)) code = newCode();
            const room = newRoom(code, game);
            rooms.set(code, room);
            const token = room.seats[0];
            return { token, state: stateFor(room, token) };
        },
        join(code, token, game) {
            return joinRoom(currentRoom(rooms.get(code)), token, game);
        },
        view(code, token) {
            return stateFor(currentRoom(rooms.get(code)), token);
        },
        act(code, token, action) {
            const room = currentRoom(rooms.get(code));
            const state = actInRoom(room, token, action);
            if (!room.seats.some(Boolean)) rooms.delete(code);
            return state;
        }
    };
}
