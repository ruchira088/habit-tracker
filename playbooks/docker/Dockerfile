ARG CLIENT_SOURCE=build
FROM --platform=$BUILDPLATFORM node:26-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM scratch AS tested
COPY build/client /app/build/client

FROM ${CLIENT_SOURCE} AS client
FROM node:26-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
ARG COMMIT
ARG BRANCH
LABEL org.opencontainers.image.source="https://github.com/ruchira088/habit-tracker" org.opencontainers.image.revision=$COMMIT
ENV NODE_ENV=production HOST=0.0.0.0 COMMIT=$COMMIT BRANCH=$BRANCH
COPY --from=client /app/build/client build/client
COPY api api
COPY app/models app/models
USER node
EXPOSE 8080 9090
CMD ["node","api/main.ts"]
