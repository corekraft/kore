FROM ghcr.io/graalvm/jdk-community:25.0.2-ol9@sha256:3a9d4b5ef050893a6bfd683ecff0b0de3da3b89d40fda513c9acf9932dec0d9d AS build
ARG GRADLE_VERSION=9.9.1
ARG GRADLE_SHA256=d8a18a7a841dd5df825d35a685fad6f2d7f12ac0c280e57b67c27b4a520ba228
WORKDIR /opt
RUN curl -fsSL -o /tmp/gradle.zip "https://services.gradle.org/distributions/gradle-${GRADLE_VERSION}-bin.zip" \
 && printf '%s  /tmp/gradle.zip\n' "${GRADLE_SHA256}" > /tmp/gradle.sha256 \
 && sha256sum -c /tmp/gradle.sha256 \
 && jar xf /tmp/gradle.zip \
 && chmod +x "/opt/gradle-${GRADLE_VERSION}/bin/gradle" \
 && rm /tmp/gradle.zip /tmp/gradle.sha256
ENV PATH="/opt/gradle-${GRADLE_VERSION}/bin:${PATH}"
WORKDIR /src
COPY settings.gradle.kts build.gradle.kts ./
COPY src ./src
RUN gradle --no-daemon bootJar \
 && mkdir /src/unpacked \
 && cd /src/unpacked \
 && jar xf /src/build/libs/*.jar

FROM ghcr.io/graalvm/jdk-community:25.0.2-ol9@sha256:3a9d4b5ef050893a6bfd683ecff0b0de3da3b89d40fda513c9acf9932dec0d9d
WORKDIR /app
COPY --from=build /src/unpacked/BOOT-INF/classes /app/classes
COPY --from=build /src/unpacked/BOOT-INF/lib /app/libs
USER 1000:1000
EXPOSE 8080
CMD ["java", "-cp", "/app/classes:/app/libs/*", "dev.kore.grants.ApplicationKt"]
