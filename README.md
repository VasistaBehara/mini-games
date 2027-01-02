# 🎮 Mini Games Arcade

A collection of classic games built with pure HTML, CSS, and JavaScript. Features a premium dark-themed design with glassmorphism effects, smooth animations, and responsive layouts.

## 🎯 Games

### Tic-Tac-Toe
The classic 3x3 strategy game with two modes:
- **🤖 vs AI** - Challenge an unbeatable Minimax AI
- **👥 2 Players** - Local multiplayer on the same device

Features:
- Score tracking (persisted in localStorage)
- Winner celebration animations
- Quick restart functionality

### Bingo
Race to complete a line first!
- **🤖 vs AI** - AI automatically marks its numbers
- **👥 2 Players** - Both players mark their own cards

Features:
- Traditional 5x5 Bingo cards (B:1-15, I:16-30, N:31-45, G:46-60, O:61-75)
- Free center space
- Win conditions: row, column, diagonal, or four corners
- **Auto-mark option** - Enable to automatically highlight called numbers
- Called numbers history display

### Dots & Boxes
Classic strategy game for 2-4 players:
- Support for human and AI players
- Board sizes: 3×3, 4×4, 5×5, 6×6
- Smart AI that prioritizes completing boxes

Features:
- Color-coded lines and boxes per player
- Turn indicator with player colors
- Auto-save/resume (localStorage)
- Extra turn when completing a box

### Memory Match

Reveal pairs on a 4×4 grid. Play solo, take turns on one device, or share a room online. A successful match keeps your turn. Unmatched cards stay visible until the current player turns them back.

### Number Slide

Arrange the tiles in order with the empty space last. Play 3×3 or 4×4 locally, or race a friend online on matching 3×3 starting boards. Every shuffle starts from a solvable position.

### Last Token

Take one to three tokens from a pile of 21. Whoever takes the last one wins. Play against the arcade AI, pass the device to a friend, or take turns online.

## 🚀 Getting Started

### Prerequisites
- Node.js (for running the development server)

### Installation
```bash
# Clone the repository
git clone https://github.com/yourusername/mini-games.git
cd mini-games

# Install dependencies
npm install

# Start development server
npm run dev
```

The games will be available at `http://localhost:8080`

### Production
The [live arcade](https://vasistabehara.github.io/mini-games/) is published to GitHub Pages by the deployment workflow on pushes to `claude`. The workflow uploads the HTML, CSS, and JavaScript directly.

## 📁 Project Structure
```
mini-games/
├── index.html           # Home page with game selection
├── tictactoe.html       # Tic-Tac-Toe game
├── bingo.html           # Bingo game
├── dotsandboxes.html    # Dots & Boxes game
├── css/
│   └── styles.css       # Complete design system & game styles
├── js/
│   ├── tictactoe.js     # Tic-Tac-Toe logic + Minimax AI
│   ├── bingo.js         # Bingo logic + AI + auto-mark
│   └── dotsandboxes.js  # Dots & Boxes logic + AI
└── package.json         # npm scripts
```

## 🎨 Design Features
- Premium dark theme with gradient accents
- Glassmorphism card effects
- Smooth CSS transitions and animations
- Fully responsive design
- Custom color palette with CSS custom properties

## 🛠 Technologies
- **HTML5** - Semantic structure
- **CSS3** - Modern features (Grid, Flexbox, Custom Properties, Animations)
- **JavaScript** - ES6+ vanilla JS, no frameworks
- **localStorage** - Persistent game state and scores

## 📝 License
MIT License - feel free to use for personal or commercial projects.

---

Built with ❤️ | Mini Games Arcade © 2026

## Online multiplayer

Online rooms work across two browsers. From the arcade, choose **Play online**, create a room, share its invite, then pick a game in the lobby. From a game page, **Play online** preselects that game. Create a room for it or enter an existing room code. Once both players join, the host starts the round. Use the same room for rematches or return to the lobby to switch games.

The online versions support two players in all six games. Bingo players alternate calling numbers and mark their own cards. The server sends each player only their own card and never sends the uncalled deck. Dots & Boxes uses a 3×3 box board and gives a player another turn for completing a box.

### Test locally

Use Node.js 22 or later. The multiplayer server uses Node’s built-in modules and does not require an install.

```sh
node --test server/*.test.mjs
node server/index.mjs
```

Open [localhost:8080/mini-games/](http://localhost:8080/mini-games/) in two independent browser sessions, for example a regular window and a private window. To test on two devices on a trusted local network, start with `HOST=0.0.0.0 node server/index.mjs` and open the computer’s LAN address on both devices. Invite links use the hostname the first player opened.

### Host public rooms

Use Cloudflare Workers Free with the SQLite-backed Durable Object binding in `wrangler.jsonc`. In Workers Builds, connect the `claude` branch of this repo to a Worker named `mini-games-rooms` and use `npx wrangler deploy` as the deployment command. The Worker serves only the room API; GitHub Pages serves the arcade.

GitHub Pages uses the deployed [room API](https://mini-games-rooms.vasistabehara-arcade.workers.dev/api/health). To move the backend, set the GitHub Actions repository variable `MULTIPLAYER_API_URL` to the new public HTTPS API base and rerun the latest Pages deployment. Keep `ARCADE_ORIGINS` limited to your actual arcade origins; if a custom domain is added later, append it with a comma.

A separate Durable Object stores each room. Game updates normally arrive through an authenticated WebSocket, and the browser falls back to periodic requests if the connection drops. An empty room is deleted when the last player leaves. Rooms also expire after two hours without a join, game action, or explicit leave; polling and idle tabs do not extend this. Refreshing the same tab can recover its seat until the room expires.

For local Workers development, use `wrangler dev` and override `ARCADE_ORIGINS` with your loopback arcade origin. Start the Node preview with `ARCADE_API_BASE=http://127.0.0.1:8787/api` to test both components together. Run `node --test server/*.test.mjs` to exercise the room rules and local server.

## Install the arcade

Open the arcade in Chrome and choose **Install app** or **Add to Home screen**. On iPhone or iPad, open the arcade in Safari and use **Share → Add to Home Screen**. Installation is optional. The same URL also works in a browser tab.

Open the arcade once online so the local games and their assets can be saved by the service worker. All six local games can then run without internet. Online rooms always need a connection to the room server.

The manifest, icons, and service worker live under the same path as the arcade, so installs on GitHub Pages stay within `/mini-games/`. When updating the offline game files, increment the cache version in `sw.js` and update its precache list if a game is added.
