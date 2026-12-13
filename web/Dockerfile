# dev: the Vite dev server (compose.yaml uses this stage with `target: dev`)
FROM node:24-slim AS dev
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
CMD ["npm", "run", "dev"]

# build: the static files
FROM dev AS build
RUN npm run build

# production (the default, last stage): nginx serving the static files. The ingress sends
# /api to the server, so nginx only serves files.
FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
