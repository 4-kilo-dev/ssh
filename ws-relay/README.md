# Yabota WebSocket Relay (`ws-relay`)

Lightweight Dockerized WebSocket relay + Caddy TLS terminator for the VPS.
Listens to PostgreSQL `LISTEN yabota_chat` and pushes real-time chat updates to
connected browsers on Vercel (`wss://<WS_HOST>/ws`).

## Deploy on VPS

1. Open ports `80` and `443` in your VPS firewall (required for Caddy automatic TLS).
2. Copy `.env.example` to `.env` and fill in `WS_HOST`, `DATABASE_URL`, `AUTH_SECRET`, and `ALLOWED_ORIGINS`.
3. Start the stack:
   ```bash
   docker compose up -d --build
   ```
4. Verify health:
   ```bash
   curl https://$WS_HOST/health
   ```
5. Set `NEXT_PUBLIC_WS_URL=wss://$WS_HOST/ws` in Vercel and redeploy.
