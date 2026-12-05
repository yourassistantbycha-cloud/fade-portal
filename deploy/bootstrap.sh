#!/bin/sh
# FADE · bootstrap server Supabase self-host + dashboard di VPS Hostinger.
# Dijalankan oleh container "fade-bootstrap" (Docker Manager) dengan /var/run/docker.sock dan /opt/fade.
# Aman dijalankan ulang: secret hanya dibuat sekali, skema hanya dipasang sekali.
set -eu

ROOT=/opt/fade
SB=$ROOT/supabase
PORTAL=$ROOT/fade-portal
RUNTIME=$ROOT/runtime
SB_REF=${SB_REF:-self-hosted/v0.8.6}
APP_DOMAIN=${APP_DOMAIN:-sales.fadeportal.com}
STUDIO_DOMAIN=${STUDIO_DOMAIN:-db.fadeportal.com}
PORTAL_REPO=${PORTAL_REPO:-https://github.com/yourassistantbycha-cloud/fade-portal.git}

log() { echo "[fade-bootstrap] $*"; }
mkdir -p "$ROOT" "$RUNTIME"

# 1. Kode dashboard (repo publik, tanpa secret).
if [ ! -d "$PORTAL/.git" ]; then
  log "clone $PORTAL_REPO"
  git clone --depth 1 "$PORTAL_REPO" "$PORTAL"
else
  git -C "$PORTAL" pull --ff-only || true
fi

# 2. File docker Supabase resmi (versi dikunci).
if [ ! -f "$SB/docker-compose.yml" ]; then
  log "ambil Supabase docker $SB_REF"
  tmp=$(mktemp -d)
  git clone --depth 1 --branch "$SB_REF" --filter=blob:none --sparse https://github.com/supabase/supabase.git "$tmp/src"
  git -C "$tmp/src" sparse-checkout set docker
  mkdir -p "$SB"
  cp -a "$tmp/src/docker/." "$SB/"
  rm -rf "$tmp"
fi

# 3. Secret dibuat di server (tidak pernah diketik/di-commit). Sekali saja.
cd "$SB"
if [ ! -f .env ]; then
  log "buat .env + secret baru"
  cp .env.example .env
  sh utils/generate-keys.sh --update-env >/dev/null
  rm -f .env.old
  chmod 600 .env
  SHOW_PW=1
fi
SHOW_PW=${SHOW_PW:-0}
setenv() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
# Pengaturan domain & keamanan diterapkan setiap kali (domain bisa diganti lalu bootstrap dijalankan ulang).
setenv SUPABASE_PUBLIC_URL "https://$APP_DOMAIN"
setenv API_EXTERNAL_URL "https://$APP_DOMAIN/auth/v1"
setenv SITE_URL "https://$APP_DOMAIN"
setenv ADDITIONAL_REDIRECT_URLS "https://$APP_DOMAIN/**"
setenv DISABLE_SIGNUP true
setenv ENABLE_PHONE_SIGNUP false
setenv ENABLE_ANONYMOUS_USERS false
setenv PROXY_DOMAIN "$STUDIO_DOMAIN"
setenv STUDIO_DEFAULT_ORGANIZATION "FADE"
setenv STUDIO_DEFAULT_PROJECT "FADE-Portal"
setenv APP_DOMAIN "$APP_DOMAIN"
grep -q '^DASHBOARD_USERNAME=supabase$' .env && setenv DASHBOARD_USERNAME fadeadmin
# Ganti password Studio: isi ROTATE_STUDIO_PASSWORD dengan kode baru (mis. tanggal) lalu deploy ulang.
# Password baru dibuat acak di server; kode yang sama tidak memicu penggantian lagi.
if [ -n "${ROTATE_STUDIO_PASSWORD:-}" ] && [ "$ROTATE_STUDIO_PASSWORD" != "$(cat "$ROOT/.studio-rotation" 2>/dev/null)" ]; then
  setenv DASHBOARD_PASSWORD "$(openssl rand -hex 16)"
  printf '%s' "$ROTATE_STUDIO_PASSWORD" > "$ROOT/.studio-rotation"
  log "password Studio diganti"
  SHOW_PW=1
fi
cp "$PORTAL/deploy/docker-compose.fade.yml" "$SB/docker-compose.fade.yml"
cp "$PORTAL/deploy/Caddyfile" "$SB/volumes/proxy/caddy/Caddyfile"
if grep -q "^COMPOSE_FILE=" .env; then
  sed -i "s|^COMPOSE_FILE=.*|COMPOSE_FILE=docker-compose.yml:docker-compose.caddy.yml:docker-compose.fade.yml|" .env
else
  echo "COMPOSE_FILE=docker-compose.yml:docker-compose.caddy.yml:docker-compose.fade.yml" >> .env
fi

# 4. Konfigurasi publik untuk dashboard (URL + anon key; aman untuk browser).
ANON=$(grep '^ANON_KEY=' .env | cut -d= -f2-)
printf "window.FADE_RUNTIME_CONFIG = { supabaseUrl: 'https://%s', publishableKey: '%s' };\n" "$APP_DOMAIN" "$ANON" > "$RUNTIME/runtime-config.js"

# 5. Jalankan stack.
log "docker compose up"
docker compose --project-directory "$SB" --env-file "$SB/.env" up -d --remove-orphans

# 6. Pasang skema FADE sekali (setelah auth selesai migrasi).
if [ ! -f "$ROOT/.schema-applied" ]; then
  log "tunggu database & auth siap"
  i=0
  PGPW=$(grep '^POSTGRES_PASSWORD=' .env | cut -d= -f2-)
  until docker exec supabase-db pg_isready -U postgres -h localhost >/dev/null 2>&1 && \
        docker exec -e PGPASSWORD="$PGPW" supabase-db psql -h localhost -U supabase_admin -d postgres -tAc "select to_regclass('auth.users') is not null" 2>/dev/null | grep -q t; do
    i=$((i+1)); [ $i -gt 90 ] && { log "timeout menunggu auth"; exit 1; }; sleep 5
  done
  log "pasang skema FADE"
  docker exec -i -e PGPASSWORD="$PGPW" supabase-db psql -h localhost -U postgres -d postgres -v ON_ERROR_STOP=1 \
    < "$PORTAL/supabase/setup/01_struktur_database.sql"
  date > "$ROOT/.schema-applied"
  log "skema terpasang"
fi

log "SELESAI. Dashboard: https://$APP_DOMAIN  ·  Studio: https://$STUDIO_DOMAIN"
if [ "$SHOW_PW" = 1 ]; then
  log "Login Studio: user=$(grep '^DASHBOARD_USERNAME=' .env | cut -d= -f2-)  password=$(grep '^DASHBOARD_PASSWORD=' .env | cut -d= -f2-)"
  log "(Simpan password ini di tempat aman. Jangan di-screenshot/dibagikan.)"
else
  log "Password Studio tidak berubah (tidak ditampilkan). Untuk ganti: isi ROTATE_STUDIO_PASSWORD lalu deploy ulang."
fi
