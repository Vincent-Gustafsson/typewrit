# One image for dev and production. Node runs the TypeScript directly (type stripping), so there
# is no build step. compose.yaml overrides the command with `npm run dev` (node --watch).
# The real server will compile LaTeX and move to the TeX Live image (see typewrit-old).
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src src
USER node
EXPOSE 3000
CMD ["node", "src/index.ts"]
