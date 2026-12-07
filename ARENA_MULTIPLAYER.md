# Arena Strike multiplayer lobby preview
- Server-persisted random matching for 1v1 and 2v2, separate queues, 30-second room deadline, fill with bots at timeout, early start when full.
- Private 6-character room codes, host-only add/remove bots and start, capacity-checked team changes, host handoff, leave and stale player cleanup.
- Premium site-themed responsive English UI. Existing solo 1v1 practice remains available.
- This is a staging branch, not a complete multiplayer game. Existing arena.html only implements local player vs bot. Matched online rooms and 2v2 deliberately do not launch local combat. Solo 1v1 bot fallback launches the original arena. Next: authoritative real-time combat/round state, synchronization, disconnect handling and 2v2 AI, then multi-device and deployment tests.
- Lobby uses one SQLite Durable Object for preview with bounded 128 rooms and 1.5-second client polling. Production should use stronger rate limiting, account identity integration, and load testing/sharding. Match deadline is evaluated when active clients poll; no background alarm.
- Pure transition checks executed in development: 14 assertions passed, covering deadline, early match, shared state, private tokens, leaving, bot fill/team balance, private join, host permissions, full teams, locked rooms, no unsupported combat, stale cleanup. Worker and browser runtime not tested yet.
