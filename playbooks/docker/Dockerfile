FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:26-bookworm-slim
WORKDIR /app
ARG COMMIT
ARG BRANCH
ENV NODE_ENV=production HOST=0.0.0.0 COMMIT=$COMMIT BRANCH=$BRANCH
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/build/client build/client
COPY api api
COPY app/models app/models
COPY package.json .
USER node
EXPOSE 8080 9090
CMD ["node","api/main.ts"]
