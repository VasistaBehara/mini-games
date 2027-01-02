import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createRooms, codePattern } from './rooms.mjs';
import { RoomError } from './game-rules.mjs';

const root = new URL('../', import.meta.url);
const contentTypes = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
    mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
    webmanifest: 'application/manifest+json', png: 'image/png' };

function json(response, status, body) {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(body));
}

async function readBody(request) {
    if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) {
        throw new RoomError(415, 'Send a JSON request.');
    }
    const body = await new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        request.on('data', chunk => {
            size += chunk.length;
            if (size <= 4096) chunks.push(chunk);
            else reject(new RoomError(413, 'Request too large.'));
        });
        request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        request.on('error', reject);
    });
    try {
        const value = JSON.parse(body);
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
        return value;
    } catch {
        throw new RoomError(400, 'Invalid JSON request.');
    }
}

async function servePage(path, response) {
    if (path === '/') {
        response.writeHead(302, { Location: '/mini-games/' });
        response.end();
        return;
    }
    const file = path === '/mini-games/' ? 'index.html' : path.slice('/mini-games/'.length);
    if (!path.startsWith('/mini-games/') ||
        !/^(?:(?:index|multiplayer|tictactoe|bingo|dotsandboxes|puzzle)\.html|manifest\.webmanifest|sw\.js|icons\/arcade-(?:180|192|512)\.png|(?:js|css)\/[a-z-]+\.(?:js|mjs|css))$/.test(file)) {
        throw new RoomError(404, 'Page not found.');
    }
    const body = await readFile(new URL(file, root)).catch(() => { throw new RoomError(404, 'File not found.'); });
    response.writeHead(200, { 'Content-Type': contentTypes[file.split('.').at(-1)] });
    response.end(body);
}

export function createArcadeServer(arcadeOrigin = null, apiBase = '/api') {
    const rooms = createRooms();
    return createServer(async (request, response) => {
        response.setHeader('X-Content-Type-Options', 'nosniff');
        try {
            const { pathname } = new URL(request.url, 'http://localhost');
            if (pathname === '/health' && request.method === 'GET') return json(response, 200, { ok: true });
            if (pathname === '/mini-games/multiplayer-config.json' && request.method === 'GET') {
                return json(response, 200, { apiBase });
            }

            if (!pathname.startsWith('/api/')) {
                if (request.method === 'GET') return await servePage(pathname, response);
                throw new RoomError(404, 'Page not found.');
            }
            const origin = request.headers.origin;
            const sameOrigin = [`http://${request.headers.host}`, `https://${request.headers.host}`].includes(origin);
            response.setHeader('Vary', 'Origin');
            if (origin && !sameOrigin && origin !== arcadeOrigin) throw new RoomError(403, 'This site is not allowed.');
            if (origin) response.setHeader('Access-Control-Allow-Origin', origin);
            if (request.method === 'OPTIONS') {
                response.writeHead(204, {
                    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
                    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
                    'Access-Control-Max-Age': '600'
                });
                return response.end();
            }

            if (pathname === '/api/health' && request.method === 'GET') return json(response, 200, { ok: true });

            const token = /^Bearer ([a-f\d]{64})$/.exec(request.headers.authorization ?? '')?.[1] ?? null;
            if (pathname === '/api/rooms' && request.method === 'POST') {
                const input = await readBody(request);
                return json(response, 201, rooms.create(input.game));
            }
            const match = /^\/api\/rooms\/([^/]+)(?:\/(join|actions))?$/.exec(pathname);
            if (!match || !codePattern.test(match[1])) throw new RoomError(404, 'Room not found.');
            const [, code, operation] = match;
            if (request.method === 'GET' && !operation) return json(response, 200, rooms.view(code, token));
            if (request.method === 'POST' && operation === 'join') {
                const input = await readBody(request);
                return json(response, 200, rooms.join(code, token, input.game));
            }
            if (request.method === 'POST' && operation === 'actions') {
                const action = await readBody(request);
                return json(response, 200, rooms.act(code, token, action));
            }
            throw new RoomError(404, 'Endpoint not found.');
        } catch (error) {
            if (error instanceof RoomError) return json(response, error.status, { error: error.message });
            console.error(error);
            return json(response, 500, { error: 'Room server error. Try again shortly.' });
        }
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const port = Number(process.env.PORT ?? 8080);
    const host = process.env.HOST ?? '127.0.0.1';
    createArcadeServer(process.env.ARCADE_ORIGIN, process.env.ARCADE_API_BASE).listen(port, host, () => {
        console.log(`Mini Games listening at http://${host}:${port}/mini-games/`);
    });
}
