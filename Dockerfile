# Check the scripts parse and the CTA schema is valid JSON before they can ship to every site.
FROM node:22-alpine AS test
WORKDIR /src
COPY src/ src/
RUN node --check src/vibesite-runtime.js && node --check src/cta.js \
 && node -e "JSON.parse(require('fs').readFileSync('src/cta.schema.json', 'utf8'))"

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=test /src/src/vibesite-runtime.js /src/src/cta.js /srv/v1/
COPY src/vibesite-runtime.css src/cta.css src/cta.schema.json /srv/v1/
COPY docs/cta.md /srv/v1/docs/cta.md
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/livez || exit 1
