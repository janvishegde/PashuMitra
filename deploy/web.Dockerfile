FROM node:22-alpine AS build
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
COPY frontend/scripts scripts
RUN npm ci
COPY frontend/ .
# The type check also reads the shared contracts and test fixtures.
COPY contracts /src/contracts
COPY shared /src/shared
RUN test -f public/models/dinov2-small-int8.onnx \
    || { echo "Muzzle model missing: run scripts/fetch_model.sh first." >&2; exit 1; }
RUN npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/frontend/dist /srv
