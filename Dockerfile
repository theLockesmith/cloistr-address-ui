# Build stage
FROM node:22.23.3-alpine AS builder

WORKDIR /app

# Copy package files
COPY package.json package-lock.json ./

# Install dependencies
RUN npm ci

# Copy source
COPY . .

# Build identity for /version.json (@cloistr/vite-config buildVersionPlugin).
# The kaniko template passes the CI_* values as build-args. CI=true makes the
# build refuse to finish when it cannot name its commit, as a CI job would;
# declared after the install because it also changes how npm installs.
# A local `docker build` without them: pass --build-arg CI= to build anyway.
ARG CI=true
ARG CI_COMMIT_SHA
ARG CI_COMMIT_REF_NAME
ARG CI_PIPELINE_ID

# Build
RUN npm run build

# Production stage - serve with nginx (unprivileged for OpenShift)
FROM nginxinc/nginx-unprivileged:alpine

# Copy built assets
COPY --from=builder /app/dist /usr/share/nginx/html

# nginx config as a template: the base image substitutes CLOISTR_* into it
# before nginx starts, which is how /config.js carries runtime service URLs.
COPY nginx.conf.template /etc/nginx/templates/default.conf.template

# No defaults: the deployment supplies every value (cloistr-config). They are
# declared empty so envsubst still substitutes them; an unset name would leave
# a literal ${CLOISTR_...} in /config.js. An unconfigured container therefore
# serves empty values and the app reports the missing setting, never a
# production host. Checked by scripts/test-config-js.sh.
# The filter keeps envsubst away from nginx's own $variables.
ENV CLOISTR_RELAY_URL="" \
    CLOISTR_SIGNER_URL="" \
    CLOISTR_BLOSSOM_URL="" \
    CLOISTR_DISCOVERY_URL="" \
    CLOISTR_APP_URL="" \
    CLOISTR_ENVIRONMENT="" \
    CLOISTR_NIP05_DOMAIN="" \
    CLOISTR_BASE_DOMAIN="" \
    NGINX_ENVSUBST_FILTER=^CLOISTR_

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
