FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production

COPY package.json ./
COPY src ./src

RUN mkdir -p /app/.data

VOLUME ["/app/.data"]

HEALTHCHECK --interval=60s --timeout=10s --start-period=20s --retries=3 \
  CMD node src/doctor.js >/dev/null || exit 1

CMD ["npm", "start"]
