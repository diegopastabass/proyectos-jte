# Imagen de mtgate. Se construye desde la raíz del workspace:
#   docker build -f deploy/Dockerfile -t mtgate:mvp .
#
# El binario es estático (musl): el mismo archivo sirve para la imagen y para
# instalarlo con systemd en cualquier Linux x86_64 o arm64 (según dónde se
# construya).

FROM rust:1-alpine AS build
RUN apk add --no-cache musl-dev gcc
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates ./crates
RUN cargo build --release --locked -p mtgate --bin mtgate \
 && strip target/release/mtgate

FROM alpine:3
RUN apk add --no-cache ca-certificates tzdata \
 && adduser -S -D -H -u 10001 -h /var/lib/mtgate mtgate \
 && mkdir -p /var/lib/mtgate && chown mtgate /var/lib/mtgate
COPY --from=build /src/target/release/mtgate /usr/local/bin/mtgate
USER mtgate
ENV MTGATE_DATA=/var/lib/mtgate \
    TZ=America/Santiago \
    RUST_LOG=info,sqlx=warn
VOLUME /var/lib/mtgate
EXPOSE 7110/udp
ENTRYPOINT ["mtgate"]
CMD ["run"]
