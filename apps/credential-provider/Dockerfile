FROM ghcr.io/graalvm/jdk-community:25i6-25.0.5.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49 AS build
ARG GRADLE_VERSION=9.9.1
ARG GRADLE_SHA256=d8a18a7a841dd5df825d35a685fad6f2d7f12ac0c280e57b67c27b4a520ba228
WORKDIR /opt
RUN curl -fsSL -o /opt/gradle.zip "https://services.gradle.org/distributions/gradle-${GRADLE_VERSION}-bin.zip" \
 && printf '%s  /opt/gradle.zip\n' "${GRADLE_SHA256}" > /opt/gradle.sha256 \
 && sha256sum -c /opt/gradle.sha256 \
 && jar xf /opt/gradle.zip \
 && chmod +x "/opt/gradle-${GRADLE_VERSION}/bin/gradle" \
 && rm /opt/gradle.zip /opt/gradle.sha256
ENV PATH="/opt/gradle-${GRADLE_VERSION}/bin:${PATH}"
WORKDIR /src
COPY settings.gradle.kts build.gradle.kts ./
COPY src ./src
RUN gradle --no-daemon jar copyRuntimeLibs

FROM ghcr.io/graalvm/jdk-community:25i6-25.0.5.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49
WORKDIR /app
COPY --from=build /src/build/libs/ /app/libs/
COPY --from=build /src/build/runtime-libs/ /app/libs/
USER 65532:65532
EXPOSE 8443
CMD ["java", "-cp", "/app/libs/*", "dev.kore.credentialprovider.MainKt"]
