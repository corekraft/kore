plugins {
    id("org.jetbrains.kotlin.jvm") version "2.4.21"
    id("org.jetbrains.kotlin.plugin.spring") version "2.4.21"
    id("org.springframework.boot") version "4.1.2"
    id("com.google.cloud.tools.jib") version "3.5.4"
}

repositories {
    mavenCentral()
}

springBoot {
    mainClass.set("dev.kore.flagger.ApplicationKt")
}

dependencies {
    implementation(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation(group = "io.micrometer", name = "micrometer-registry-otlp", version = "1.17.2")
    implementation(group = "org.springframework.boot", name = "spring-boot-opentelemetry", version = "4.1.2")
    implementation("org.springframework.security:spring-security-oauth2-jose")
    implementation("org.springframework.boot:spring-boot-starter-jdbc:4.1.2")
    implementation("org.jetbrains.kotlin:kotlin-reflect")
    implementation("tools.jackson.module:jackson-module-kotlin")
    implementation("org.flywaydb:flyway-core:12.4.0")
    implementation("org.flywaydb:flyway-database-postgresql:12.4.0")
    implementation("org.postgresql:postgresql:42.7.14")
    implementation(platform("org.jdbi:jdbi3-bom:3.55.0"))
    implementation("org.jdbi:jdbi3-core")
    testImplementation("org.springframework.boot:spring-boot-starter-test:4.1.2")
    testImplementation("org.testcontainers:testcontainers-postgresql:2.0.5")
}

tasks.test {
    useJUnitPlatform()
}

tasks.register<JavaExec>("migrate") {
    mainClass.set("dev.kore.flagger.persistence.MigrateKt")
    classpath = sourceSets["main"].runtimeClasspath
}

val graalvmBase =
    "ghcr.io/graalvm/jdk-community:25.0.2-ol9@sha256:3a9d4b5ef050893a6bfd683ecff0b0de3da3b89d40fda513c9acf9932dec0d9d"

jib {
    from {
        image = graalvmBase
    }
    container {
        mainClass = "dev.kore.flagger.ApplicationKt"
        user = "65532"
        filesModificationTime = "1970-01-01T00:00:01Z"
    }
}
