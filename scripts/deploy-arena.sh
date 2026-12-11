#!/usr/bin/env bash
# Build Glimmerfall Arena, ship it to the Oracle box and restart the gameplay
# server behind Caddy.
#
#   ORACLE_HOST=ubuntu@your-server ORACLE_KEY=~/.ssh/id_rsa \
#     ARENA_DOMAIN=arena.example.com ./scripts/deploy-arena.sh
#
# All three are required. The defaults below stop the script with a clear
# message when one is missing, so no private host details live in this file.
#
# The host needs passwordless sudo, Caddy and Node 20+ (all already present on
# the Glimmerfall server). Nothing from `.env.local` is copied.
set -euo pipefail

HOST="${ORACLE_HOST:?set ORACLE_HOST, for example ubuntu@your-server}"
KEY="${ORACLE_KEY:?set ORACLE_KEY to the path of the ssh private key}"
DOMAIN="${ARENA_DOMAIN:?set ARENA_DOMAIN, for example arena.example.com}"
REMOTE="/opt/glimmerfall-arena"
UNIT="glimmerfall-arena"
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="${GLIMMER_WORK:-/tmp/glimmermoba-build}/dist"

SSH=(ssh -i "$KEY" -o BatchMode=yes -o StrictHostKeyChecking=accept-new)

# This host has no rsync, so ship directories as a tar stream over ssh.
ship() {
  local source="$1" target="$2"
  shift 2
  tar -C "$source" "$@" -czf - . | "${SSH[@]}" "$HOST" "mkdir -p $target && tar -xzf - -C $target"
}

echo "== building client (arena server: https://$DOMAIN)"
VITE_ARENA_SERVER="https://$DOMAIN" npm run build --prefix "$REPO"

if [[ ! -f "$DIST/index.html" ]]; then
  echo "build output missing at $DIST" >&2
  exit 1
fi

echo "== preparing $HOST:$REMOTE"
"${SSH[@]}" "$HOST" "sudo mkdir -p $REMOTE/web $REMOTE/server && sudo chown -R \$(id -u):\$(id -g) $REMOTE"

echo "== shipping client"
"${SSH[@]}" "$HOST" "rm -rf $REMOTE/web && mkdir -p $REMOTE/web"
ship "$DIST" "$REMOTE/web"

echo "== shipping gameplay server"
ship "$REPO/server" "$REMOTE/server" --exclude node_modules

echo "== installing server dependencies"
"${SSH[@]}" "$HOST" "cd $REMOTE/server && npm install --omit=dev --no-audit --no-fund"

echo "== writing systemd unit"
"${SSH[@]}" "$HOST" "sudo tee /etc/systemd/system/$UNIT.service >/dev/null" <<EOF
[Unit]
Description=Glimmerfall Arena gameplay server
After=network.target

[Service]
Type=simple
User=ubuntu
WorkingDirectory=$REMOTE/server
Environment=NODE_ENV=production
Environment=PORT=8101
Environment=HOST=127.0.0.1
ExecStart=/usr/bin/node $REMOTE/server/index.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF

echo "== writing caddy site"
"${SSH[@]}" "$HOST" "sudo mkdir -p /etc/caddy/conf.d && grep -q 'conf.d/\*.caddy' /etc/caddy/Caddyfile || echo 'import /etc/caddy/conf.d/*.caddy' | sudo tee -a /etc/caddy/Caddyfile >/dev/null"
"${SSH[@]}" "$HOST" "sudo tee /etc/caddy/conf.d/glimmerfall-arena.caddy >/dev/null" <<EOF
$DOMAIN {
	encode zstd gzip

	# handle blocks run before try_files, so /health and /ws never fall
	# through to the index.html rewrite.
	handle /ws* {
		reverse_proxy 127.0.0.1:8101
	}

	handle /health {
		reverse_proxy 127.0.0.1:8101
	}

	handle {
		root * $REMOTE/web
		try_files {path} /index.html
		file_server
	}

	header /manifest.webmanifest Content-Type "application/manifest+json"
	header /manifest.webmanifest Cache-Control "no-cache"
	header /icons/* Cache-Control "public, max-age=604800"
	header /assets/* Cache-Control "public, max-age=31536000, immutable"
}
EOF

echo "== applying caddy config"
"${SSH[@]}" "$HOST" "sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null && sudo systemctl reload caddy"

echo "== starting gameplay server"
"${SSH[@]}" "$HOST" "sudo systemctl daemon-reload && sudo systemctl enable --now $UNIT >/dev/null && sudo systemctl restart $UNIT"

echo "== health check"
"${SSH[@]}" "$HOST" "sleep 1; curl -sS --max-time 5 http://127.0.0.1:8101/health"
echo
echo "== public check"
curl -sS --max-time 20 "https://$DOMAIN/health"
echo
echo "deployed https://$DOMAIN/"
