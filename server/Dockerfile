# The server compiles LaTeX itself: full TeX Live with Node 24 copied in
FROM node:24-slim AS node
FROM texlive/texlive:latest
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
 && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
 && mkdir -p /data/projects && chown texlive:texlive /data/projects
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src src
USER texlive
ENV PROJECTS_DIR=/data/projects
EXPOSE 3000 3001
CMD ["node", "src/index.ts"]
