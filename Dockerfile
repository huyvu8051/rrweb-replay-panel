# The plugin as an image, so Grafana can get it from an initContainer rather
# than from a URL.
#
# Grafana's own installer takes `url;id` and would be less machinery -- but
# that needs the zip served somewhere the cluster can reach anonymously, and
# this repository is private. An image we already push to ghcr avoids
# publishing the artifact to get it deployed.
FROM node:24-alpine AS build
WORKDIR /src
# Dependencies first, so a source edit does not reinstall 1200 packages.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && test -s dist/module.js && test -s dist/plugin.json

# Nothing runs from this image; it exists to be copied out of.
FROM alpine:3.21
COPY --from=build /src/dist /plugin
