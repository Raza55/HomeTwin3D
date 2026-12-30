# Modified for HomeTwin3D: build this independent repository. See ../ORIGIN.md.
#
# Releases are prebuilt by .github/workflows/addon-image.yml (config.yaml
# `image:`), so Home Assistant only downloads them. This file also builds
# locally (Supervisor fallback, docker build).

# Stage 1: build the web app once on the build machine itself: its output is
# the same for every architecture, so no emulated (slow) ARM build is needed.
FROM --platform=$BUILDPLATFORM node:22-alpine AS builder

# SOURCE_REF: the commit to build (CI passes it; local builds use main).
# BUILD_VERSION is part of the step so a new version never reuses an old clone.
ARG SOURCE_REF=main
ARG BUILD_VERSION
RUN apk add --no-cache git
WORKDIR /app
RUN echo "HomeTwin3D ${BUILD_VERSION} from ${SOURCE_REF}" \
 && git clone --filter=blob:none https://github.com/Raza55/HomeTwin3D.git . \
 && git checkout --quiet "${SOURCE_REF}"
RUN npm ci
ENV NODE_OPTIONS="--max-old-space-size=4096"
# Behind an HTTPS reverse proxy the app reaches HA through /ha-ws (nginx.conf).
# No service worker: a cached app shell kept wall tablets on old versions.
ENV VITE_HA_WS_PROXY=1 HOMETWIN_NO_SERVICE_WORKER=1
RUN npm run build -- --mode addon
# Compress text assets once (nginx gzip_static): best ratio and no compression
# work on the Home Assistant host for every request.
RUN find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.json' \) -size +1k -exec gzip -9 -k {} +

# Stage 2: serve with nginx on the HA base image (one tag for every architecture).
# Alpine 3.24 gets security updates until June 2028. CI reads this line and checks
# nginx.conf and the services in the same image (.github/workflows/ci.yml).
FROM ghcr.io/home-assistant/base:3.24

RUN apk add --no-cache nginx nodejs

COPY --from=builder /app/dist /var/www/html
COPY nginx.conf /etc/nginx/http.d/default.conf
RUN touch /etc/nginx/hometwin-pin.map
COPY run.sh /etc/services.d/nginx/run
RUN chmod +x /etc/services.d/nginx/run

# Calendar API (JSON over HTTP, see DOCS.md), reached through nginx at /api/calendar/
COPY calendar-api.mjs /opt/hometwin/calendar-api.mjs
COPY calendar-api-run.sh /etc/services.d/calendar-api/run
RUN chmod +x /etc/services.d/calendar-api/run

# Private album photos, authenticated with the viewer's Home Assistant session.
COPY immich-api.mjs /opt/hometwin/immich-api.mjs
COPY immich-api-run.sh /etc/services.d/immich-api/run
RUN chmod +x /etc/services.d/immich-api/run

# KALO consumption bridge (kalo-api.mjs), reached through nginx at /api/kalo/.
COPY kalo-api.mjs /opt/hometwin/kalo-api.mjs
COPY kalo-login-flow.mjs /opt/hometwin/kalo-login-flow.mjs
COPY kalo-api-run.sh /etc/services.d/kalo-api/run
RUN chmod +x /etc/services.d/kalo-api/run

# Tells Home Assistant when the web server hangs: with the watchdog of the add-on switched on
# it is restarted then. The build stamp is part of the image, so this also works without any data.
HEALTHCHECK --interval=60s --timeout=10s --start-period=60s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8099/version.json"]
