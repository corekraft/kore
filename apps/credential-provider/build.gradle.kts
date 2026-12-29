plugins {
    id("org.jetbrains.kotlin.jvm") version "2.4.21"
    id("com.google.protobuf") version "0.10.1"
}

repositories {
    mavenCentral()
}

dependencies {
    implementation("io.grpc:grpc-netty:1.86.0")
    implementation("io.grpc:grpc-protobuf:1.86.0")
    implementation("io.grpc:grpc-stub:1.86.0")
    implementation("com.google.protobuf:protobuf-java:4.37.1")
    implementation("com.fasterxml.jackson.core:jackson-databind:2.23.1")
    testImplementation("org.bouncycastle:bcpkix-jdk18on:1.87")
    testImplementation(platform("org.junit:junit-bom:5.14.5"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

protobuf {
    protoc {
        artifact = "com.google.protobuf:protoc:4.37.1"
    }
    plugins {
        create("grpc") {
            artifact = "io.grpc:protoc-gen-grpc-java:1.86.0:linux-x86_64@exe"
        }
    }
    generateProtoTasks {
        all().forEach { it.plugins { create("grpc") } }
    }
}

tasks.test {
    useJUnitPlatform()
}

val copyRuntimeLibs by tasks.registering(Copy::class) {
    from(configurations.runtimeClasspath)
    into(layout.buildDirectory.dir("runtime-libs"))
}
