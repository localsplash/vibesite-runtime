# Check the script parses before it can ship to every site.
FROM node:22-alpine AS test
WORKDIR /src
COPY src/ src/
RUN node --check src/vibesite-runtime.js

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=test /src/src/vibesite-runtime.js /srv/v1/vibesite-runtime.js
COPY src/vibesite-runtime.css /srv/v1/vibesite-runtime.css
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/livez || exit 1
