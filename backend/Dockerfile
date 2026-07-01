FROM node:20-alpine

WORKDIR /app

# Dépendances système pour pdf-parse et autres
RUN apk add --no-cache curl python3 make g++

COPY package.json ./
RUN npm install --production

COPY src/ ./src/

# Dossier uploads persistant
RUN mkdir -p /app/uploads

EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --retries=5 \
  CMD curl -f http://localhost:4000/health || exit 1

CMD ["node", "src/index.js"]
