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

val demo: SourceSet by sourceSets.creating {
    compileClasspath += sourceSets.main.get().output
    runtimeClasspath += sourceSets.main.get().output
}

configurations["demoImplementation"].extendsFrom(configurations.implementation.get())

sourceSets.test {
    compileClasspath += demo.output
    runtimeClasspath += demo.output
}

tasks.register<org.springframework.boot.gradle.tasks.bundling.BootJar>("demoJar") {
    archiveClassifier.set("demo")
    mainClass.set("dev.kore.agentruntimedemo.DemoApplicationKt")
    targetJavaVersion.set(JavaVersion.VERSION_25)
    classpath(demo.runtimeClasspath)
}

dependencies {
    implementation(platform(org.springframework.boot.gradle.plugin.SpringBootPlugin.BOM_COORDINATES))
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-actuator")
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
