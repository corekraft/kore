plugins {
    id("org.jetbrains.kotlin.jvm") version "2.4.21"
    id("org.jetbrains.kotlin.plugin.spring") version "2.4.21"
    id("org.springframework.boot") version "4.1.2"
}

repositories {
    mavenCentral()
}

springBoot {
    mainClass.set("dev.kore.flags.ApplicationKt")
}

dependencies {
    implementation(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.boot:spring-boot-starter-jdbc:4.1.2")
    implementation("org.jetbrains.kotlin:kotlin-reflect")
    implementation("tools.jackson.module:jackson-module-kotlin")
    implementation("org.flywaydb:flyway-core:12.4.0")
    implementation("org.flywaydb:flyway-database-postgresql:12.4.0")
    implementation("org.postgresql:postgresql:42.7.14")
    testImplementation("org.springframework.boot:spring-boot-starter-test:4.1.2")
    testImplementation("org.testcontainers:testcontainers-postgresql:2.0.5")
}

tasks.test {
    useJUnitPlatform()
}

tasks.register<JavaExec>("migrate") {
    mainClass.set("dev.kore.flags.migration.MigrateKt")
    classpath = sourceSets["main"].runtimeClasspath
}
