plugins {
    id("org.jetbrains.kotlin.jvm") version "2.4.21"
    id("org.jetbrains.kotlin.plugin.spring") version "2.4.21"
    id("org.springframework.boot") version "4.1.2"
}

repositories {
    mavenCentral()
}

springBoot {
    mainClass.set("dev.kore.agentruntime.ApplicationKt")
}

dependencies {
    implementation(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
    implementation("org.springframework.security:spring-security-oauth2-jose")
    implementation("org.jetbrains.kotlin:kotlin-reflect")
    implementation("tools.jackson.module:jackson-module-kotlin")
    implementation("dev.openfeature:sdk") {
        version {
            strictly("1.23.0")
        }
    }
    implementation("dev.openfeature.contrib.providers:ofrep") {
        version {
            strictly("0.0.2")
        }
    }
    testImplementation("org.springframework.boot:spring-boot-starter-test:4.1.2")
}

tasks.processResources {
    from("flags.yaml")
}

tasks.test {
    useJUnitPlatform()
}
