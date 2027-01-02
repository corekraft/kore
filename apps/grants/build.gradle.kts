plugins {
    id("org.jetbrains.kotlin.jvm") version "2.4.21"
    id("org.jetbrains.kotlin.plugin.spring") version "2.4.21"
    id("org.springframework.boot") version "4.1.4"
    id("com.google.cloud.tools.jib") version "3.5.4"
    id("com.diffplug.spotless") version "8.12.0"
    id("dev.detekt") version "2.0.0-alpha.7"
}

repositories {
    mavenCentral()
}

spotless {
    ratchetFrom("origin/main")
    kotlin {
        ktlint("1.8.0")
        ktfmt("0.64").kotlinlangStyle()
    }
}

detekt {
    buildUponDefaultConfig = true
    baseline = file("detekt-baseline.xml")
}

tasks.named("detekt") { enabled = false }

tasks.named("check") { dependsOn("detektMain", "detektTest") }

springBoot {
    mainClass.set("dev.kore.grants.ApplicationKt")
}

dependencies {
    implementation(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation(group = "io.micrometer", name = "micrometer-registry-otlp", version = "1.17.2")
    implementation(group = "org.springframework.boot", name = "spring-boot-opentelemetry", version = "4.1.4")
    implementation("org.springframework.security:spring-security-oauth2-jose")
    implementation("org.springframework.boot:spring-boot-starter-jdbc:4.1.4")
    implementation(platform("org.jdbi:jdbi3-bom:3.55.0"))
    implementation("org.jdbi:jdbi3-core")
    implementation("org.jetbrains.kotlin:kotlin-reflect")
    implementation("tools.jackson.module:jackson-module-kotlin")
    implementation("org.flywaydb:flyway-core:12.4.0")
    implementation("org.flywaydb:flyway-database-postgresql:12.4.0")
    implementation("org.postgresql:postgresql:42.7.14")
    testImplementation("org.springframework.boot:spring-boot-starter-test:4.1.4")
    testImplementation("org.testcontainers:testcontainers-postgresql:2.0.5")
}

tasks.test {
    useJUnitPlatform()
    inputs.property("KORE_POSTGRESQL_URL", providers.environmentVariable("KORE_POSTGRESQL_URL").orElse(""))
    inputs.property("KORE_POSTGRESQL_USER", providers.environmentVariable("KORE_POSTGRESQL_USER").orElse(""))
}

val graalvmBase =
    "ghcr.io/graalvm/jdk-community:25i6-25.0.5.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49"

jib {
    from {
        image = graalvmBase
    }
    container {
        mainClass = "dev.kore.grants.ApplicationKt"
        user = "65532"
        filesModificationTime = "1970-01-01T00:00:01Z"
    }
}
