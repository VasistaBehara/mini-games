import { DurableObject } from 'cloudflare:workers';
import { RoomError } from './game-rules.mjs';
import { actInRoom, codePattern, currentRoom, isExpired, joinRoom, newCode,
    newRoom, roomLifetime, sessionPattern, stateFor } from './rooms.mjs';

const noStore = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const storageKey = 'room';

function json(body, status = 200) {
    return Response.json(body, { status, headers: noStore });
}

function problem(error) {
    if (error instanceof RoomError) return json({ error: error.message }, error.status);
    console.error('Room operation failed', error);
    return json({ error: 'Room server error. Try again shortly.' }, 500);
}

async function readBody(request) {
    if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') ?? '')) {
        throw new RoomError(415, 'Send a JSON request.');
    }
    const reader = request.body?.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let text = '';
    if (!reader) throw new RoomError(400, 'Invalid JSON request.');
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            if (bytes > 4096) throw new RoomError(413, 'Request too large.');
            text += decoder.decode(value, { stream: true });
        }
        text += decoder.decode();
    } finally {
        // Release the stream even when size validation rejects the body.
        if (bytes > 4096) void reader.cancel().catch(() => {});
        reader.releaseLock();
    }
    try {
        const value = JSON.parse(text);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
        return value;
    } catch {
        throw new RoomError(400, 'Invalid JSON request.');
    }
}

function tokenFrom(request) {
    return /^Bearer ([a-f\d]{64})$/.exec(request.headers.get('Authorization') ?? '')?.[1] ?? null;
}

function roomObject(env, code) {
    return env.ROOMS.get(env.ROOMS.idFromName(code));
}

async function route(request, env) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/api/health') return json({ ok: true, live: true });
    if (request.method === 'POST' && url.pathname === '/api/rooms') {
        const data = await readBody(request);
        for (let attempt = 0; attempt < 3; attempt++) {
            const code = newCode();
            const result = await roomObject(env, code).fetch(new Request(
                new URL(`/api/rooms/${code}/create`, url), {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
                }
            ));
            if (result.status !== 409) return result;
        }
        throw new RoomError(503, 'Could not allocate a room. Try again.');
    }

    const match = /^\/api\/rooms\/([^/]+)(?:\/(join|actions|live))?$/.exec(url.pathname);
    if (match && codePattern.test(match[1])) {
        const [, code, operation] = match;
        if (operation === 'live' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket' &&
            !request.headers.get('Origin')) throw new RoomError(403, 'This site is not allowed.');
        return roomObject(env, code).fetch(request);
    }

    throw new RoomError(404, 'Endpoint not found.');
}

export default {
    async fetch(request, env) {
        const origin = request.headers.get('Origin');
        const allowed = env.ARCADE_ORIGINS.split(',').map(value => value.trim());
        if (origin && !allowed.includes(origin)) return json({ error: 'This site is not allowed.' }, 403);
        if (request.method === 'OPTIONS') {
            return new Response(null, {
                status: 204,
                headers: {
                    'Access-Control-Allow-Origin': origin ?? allowed[0],
                    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
                    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
                    'Access-Control-Max-Age': '600',
                    Vary: 'Origin'
                }
            });
        }

        let response;
        try {
            response = await route(request, env);
        } catch (error) {
            response = problem(error);
        }
        if (response.status === 101 || !origin) return response;
        const headers = new Headers(response.headers);
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Vary', 'Origin');
        return new Response(response.body, { status: response.status, headers });
    }
};

export class ArcadeRoom extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        this.ctx = ctx;
        this.room = null;
        ctx.blockConcurrencyWhile(async () => {
            this.room = (await ctx.storage.get(storageKey)) ?? null;
        });
    }

    async persist() {
        const room = this.room;
        if (!room.seats.some(Boolean)) {
            this.room = null;
            await Promise.all([this.ctx.storage.delete(storageKey), this.ctx.storage.deleteAlarm()]);
            return;
        }
        await Promise.all([
            this.ctx.storage.put(storageKey, room),
            this.ctx.storage.setAlarm(room.touched + roomLifetime)
        ]);
    }

    sendView(socket, token) {
        if (!token) return;
        try {
            const state = stateFor(currentRoom(this.room), token);
            socket.send(JSON.stringify(state));
        } catch (error) {
            if (error instanceof RoomError) socket.close(error.status === 404 ? 4404 : 4401, 'Room session ended');
            else console.warn('Could not update a room connection.');
        }
    }

    broadcast() {
        for (const socket of this.ctx.getWebSockets()) this.sendView(socket, socket.deserializeAttachment());
    }

    async fetch(request) {
        try {
            const segments = new URL(request.url).pathname.split('/');
            const code = segments[3];
            const operation = segments[4];
            const token = tokenFrom(request);
            if (operation === 'create' && request.method === 'POST') {
                const input = await readBody(request);
                if (this.room && !isExpired(this.room)) return json({ error: 'Room code already in use.' }, 409);
                this.room = newRoom(code, input.game);
                const host = this.room.seats[0];
                const state = stateFor(this.room, host);
                await this.persist();
                return json({ token: host, state }, 201);
            }
            if (operation === 'join' && request.method === 'POST') {
                const input = await readBody(request);
                const room = currentRoom(this.room);
                const version = room.version;
                const result = joinRoom(room, token, input.game);
                if (room.version !== version) {
                    await this.persist();
                    this.broadcast();
                }
                return json(result);
            }
            if (operation === 'actions' && request.method === 'POST') {
                const action = await readBody(request);
                const result = actInRoom(currentRoom(this.room), token, action);
                await this.persist();
                this.broadcast();
                return json(result);
            }
            const room = currentRoom(this.room);
            if (operation === 'live' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
                if (this.ctx.getWebSockets().length >= 8) throw new RoomError(429, 'Too many room connections.');
                const [client, server] = Object.values(new WebSocketPair());
                this.ctx.acceptWebSocket(server);
                return new Response(null, { status: 101, webSocket: client });
            }
            if (!operation && request.method === 'GET') return json(stateFor(room, token));
            throw new RoomError(404, 'Endpoint not found.');
        } catch (error) {
            return problem(error);
        }
    }

    webSocketMessage(socket, message) {
        if (typeof message !== 'string' || !sessionPattern.test(message) || socket.deserializeAttachment()) {
            socket.close(4401, 'Invalid room session');
            return;
        }
        try {
            stateFor(currentRoom(this.room), message);
            socket.serializeAttachment(message);
            this.sendView(socket, message);
        } catch (error) {
            socket.close(error.status === 404 ? 4404 : 4401, 'Room session ended');
        }
    }

    webSocketClose(socket, code) {
        if (code !== 1006 && code !== 1005) socket.close(code);
    }

    async alarm() {
        if (!this.room) return;
        if (!isExpired(this.room)) {
            await this.ctx.storage.setAlarm(this.room.touched + roomLifetime);
            return;
        }
        this.room = null;
        await this.ctx.storage.delete(storageKey);
        for (const socket of this.ctx.getWebSockets()) socket.close(4404, 'Room expired');
    }
}
