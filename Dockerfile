# Two stages: dependencies are not installed at all (the app has none), so the
# build is a single COPY. The runtime image is the Bun binary plus four source files.
FROM oven/bun:1.4.4-slim AS build
WORKDIR /app
COPY package.json tsconfig.json ./
COPY src ./src
RUN bun build src/server.ts --outdir dist --target bun --minify

FROM oven/bun:1.4.4-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=8080
COPY --from=build /app/dist/server.js ./server.js
USER bun
EXPOSE 8080
ENTRYPOINT ["bun", "server.js"]
