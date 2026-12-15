FROM node:24-slim AS dev
# Disables IBM telemetry in Carbon Charts' install step
ENV IBM_TELEMETRY_DISABLED=true
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
CMD ["npm", "run", "dev"]

FROM dev AS build
# The release (the image's short sha), sent along with browser error reports
ARG RELEASE=dev
ENV VITE_RELEASE=$RELEASE
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/build /usr/share/nginx/html
EXPOSE 8080
