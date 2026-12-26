# OBLIVION

A minimalist Discord study bot with voice/study tracking, leaderboards, an economy system, and a web dashboard.

## Features

* **Study Tracking** — Track study hours and voice channel activity
* **Leaderboards & Cards** — `/leaderboard` and dynamic profile/rank cards
* **Economy & Ranks** — Earn coins, unlock gear/skins, and progress through ranks
* **To-Do List** — Manage study tasks directly inside Discord
* **Web Dashboard** — Dark obsidian (`#0d0e12`) & gold (`#D4AF37`) Express dashboard with Discord OAuth2
* **Legal Pages** — Built-in `/tos` and `/privacy` routes

## Tech Stack

* **Runtime:** Node.js
* **Bot:** `discord.js`
* **Backend / Dashboard:** Express
* **Storage:** Local JSON (`data.json`, ignored in git)

## Setup

1. Clone the repository:
```bash
git clone https://github.com/prajwal-nidwanche/OBLIVION.git
cd OBLIVION

```


2. Install dependencies:
```bash
npm install

```


3. Create a `.env` file with your Discord bot token and OAuth2 credentials (never commit `.env` or `data.json`).
4. Run the bot:
```bash
node index.js

```



## License

MIT
