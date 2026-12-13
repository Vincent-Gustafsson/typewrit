FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src src
RUN mkdir -p /data/projects && chown node:node /data/projects
USER node
ENV PROJECTS_DIR=/data/projects
EXPOSE 3000 3001
CMD ["node", "src/index.ts"]
