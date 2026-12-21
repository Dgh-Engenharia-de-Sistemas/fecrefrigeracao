FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && cp src/db/schema.sql src/db/services.sql dist/db/

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node index.html mascote-fec.png mascote-flavinho.png modelo.jpeg ./
COPY --chown=node:node admin ./admin
COPY --chown=node:node img ./img
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
