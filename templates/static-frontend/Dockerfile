FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e
LABEL org.opencontainers.image.source="https://github.com/corekraft/kore"
COPY nginx.conf /etc/nginx/conf.d/default.conf
USER 0
RUN apk add --no-cache curl=8.23.0-r0 libcurl=8.23.0-r0 zlib=1.4-r0 brotli-libs=1.2.1-r0
USER 101
COPY src/ /usr/share/nginx/html/
EXPOSE 8080
