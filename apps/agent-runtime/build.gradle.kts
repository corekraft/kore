import java.nio.file.Files
import java.nio.file.attribute.PosixFilePermissions
import java.security.MessageDigest
import java.time.Instant

plugins {
    id("org.jetbrains.kotlin.jvm") version "2.4.21"
    id("org.jetbrains.kotlin.plugin.spring") version "2.4.21"
    id("org.springframework.boot") version "4.1.4"
    id("com.google.cloud.tools.jib") version "3.5.4"
}

version = file("VERSION").readText().trim()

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
    testImplementation("org.springframework.boot:spring-boot-starter-test:4.1.4")
    constraints {
        implementation("com.fasterxml.jackson.core:jackson-core:2.22.3")
        implementation("com.fasterxml.jackson.core:jackson-databind:2.22.3")
        implementation("com.fasterxml.jackson.datatype:jackson-datatype-jsr310:2.22.3")
    }
}

tasks.processResources {
    from("flags.yaml")
}

apply(from = "kubectl-ate.gradle.kts")
val programVersion = extra["kubectlAteVersion"] as String
val programSource = extra["kubectlAteSource"] as String
val programSha256 = extra["kubectlAteSha256"] as String
val programDirectory = extra["kubectlAteDirectory"] as File
apply(from = "kubectl-ate-licences.gradle.kts")
val licenceSource = extra["kubectlAteSourceArchive"] as String
val licenceDirectory = extra["kubectlAteLicenceDirectory"] as File
val goLicenceDirectory = extra["kubectlAteGoLicenceDirectory"] as File
val licenceSha256 = extra["kubectlAteLicencesSha256"] as String
val programGoVersion = extra["kubectlAteGoVersion"] as String
tasks.named("checkKubectlAteLicences") { mustRunAfter("fetchKubectlAte") }

val testParts = mapOf<String, List<String>>(
    "first" to listOf(
        "dev.kore.agentruntime.substrate.*",
        "dev.kore.agentruntime.transcript.Command*",
        "dev.kore.agentruntime.ApplicationContextTest",
        "dev.kore.agentruntime.ImageProgramTest",
        "dev.kore.agentruntime.ArchiveAdapterWiringTest",
        "dev.kore.agentruntime.ImageBuildTest",
        "dev.kore.agentruntime.RefusalTest",
        "dev.kore.agentruntime.RuntimeLibraryVersionsTest",
        "dev.kore.agentruntime.WorkloadChartConsentTest",
        "dev.kore.agentruntime.WorkloadChartConsentTestKt",
        "dev.kore.agentruntime.WorkloadChartGrantsTest",
        "dev.kore.agentruntime.WorkloadChartGrantsTestKt",
        "dev.kore.agentruntime.WorkloadChartIdentityTest",
    ),
    "second" to listOf(
        "dev.kore.agentruntime.api.*",
        "dev.kore.agentruntime.transcript.Transcript*",
        "dev.kore.agentruntime.transcript.CapturedStore",
        "dev.kore.agentruntime.transcript.FakeTranscriptStore",
        "dev.kore.agentruntime.transcript.FormEntry",
        "dev.kore.agentruntime.transcript.StoppingStore",
        "dev.kore.agentruntime.transcript.StoredTranscript",
        "dev.kore.agentruntime.access.*",
        "dev.kore.agentruntime.admission.*",
        "dev.kore.agentruntime.archive.*",
        "dev.kore.agentruntime.cluster.*",
        "dev.kore.agentruntime.config.*",
        "dev.kore.agentruntime.consent.*",
        "dev.kore.agentruntime.credentials.*",
        "dev.kore.agentruntime.flags.*",
        "dev.kore.agentruntime.grants.*",
        "dev.kore.agentruntime.guestexec.*",
        "dev.kore.agentruntime.guestscan.*",
        "dev.kore.agentruntime.identity.*",
        "dev.kore.agentruntime.result.*",
        "dev.kore.agentruntime.sandbox.*",
        "dev.kore.agentruntime.services.*",
        "dev.kore.agentruntime.settings.*",
        "dev.kore.agentruntime.shape.*",
        "dev.kore.agentruntime.undercurrent.*",
        "dev.kore.agentruntime.work.*",
    ),
)

val requestedPart: String? = providers.gradleProperty("testPart").orNull
requestedPart?.let { part ->
    check(part in testParts) {
        "No test part named `$part`. Run with -PtestPart set to one of ${testParts.keys.joinToString(", ")}, or leave it out to run every test."
    }
}

fun testPartGlob(pattern: String): Regex =
    Regex(pattern.split("*").joinToString(".*") { Regex.escape(it) })

val checkTestParts by tasks.registering {
    val classes = sourceSets["test"].output.classesDirs
    inputs.files(classes)
    dependsOn("compileTestKotlin")
    doLast {
        val names = classes.files.flatMap { dir ->
            dir.walkTopDown()
                .filter { it.isFile && it.extension == "class" }
                .map { it.relativeTo(dir).path.removeSuffix(".class").replace(File.separatorChar, '.') }
                .toList()
        }.filter { '$' !in it }.toSet()
        val problems = names.sorted().mapNotNull { name ->
            val parts = testParts.filterValues { patterns -> patterns.any { testPartGlob(it).matches(name) } }.keys
            when (parts.size) {
                1 -> null
                0 -> "$name is in no test part. Add a pattern that matches it to testParts in apps/agent-runtime/build.gradle.kts."
                else -> "$name is in ${parts.sorted().joinToString(" and ")}. Keep it in one test part only, in testParts in apps/agent-runtime/build.gradle.kts."
            }
        }
        check(problems.isEmpty()) { problems.joinToString("\n") }
    }
}

tasks.test {
    useJUnitPlatform()
    inputs.dir("charts/workload")
    dependsOn("checkTestParts")
    filter {
        requestedPart?.let { testParts.getValue(it) }?.forEach { includeTestsMatching(it) }
    }
}

val graalvmBase =
    "ghcr.io/graalvm/jdk-community:25i6-25.0.5.1-ol9@sha256:d143925e6a183eb378a75e36e92cae1a1a971546e2180d9c08d55048a003ab49"
val otelAgentVersion = "2.33.1"
val otelAgentSha256 =
    "e43a270df53c6f423e0ab157be9c27ccc01d5dc3232e162fe54777573db2f149"

val imageFileTime = "1970-01-01T00:00:01Z"

fun normaliseFileTimes(dir: File) {
    val millis = Instant.parse(imageFileTime).toEpochMilli()
    dir.walkTopDown().filter { it.isFile }.forEach { it.setLastModified(millis) }
}

val otelAgentJar = layout.buildDirectory.file("agent/opentelemetry-javaagent.jar")
val imageStage = layout.buildDirectory.dir("image")

val fetchOtelAgent by tasks.registering {
    outputs.file(otelAgentJar)
    doLast {
        val target = otelAgentJar.get().asFile
        target.parentFile.mkdirs()
        val url =
            "https://github.com/open-telemetry/opentelemetry-java-instrumentation/releases/download/" +
                "v$otelAgentVersion/opentelemetry-javaagent.jar"
        uri(url).toURL().openStream().use { input -> target.outputStream().use { input.copyTo(it) } }
        val actual =
            MessageDigest.getInstance("SHA-256").digest(target.readBytes())
                .joinToString("") { "%02x".format(it) }
        check(actual == otelAgentSha256) {
            target.delete()
            "opentelemetry-javaagent.jar $otelAgentVersion has SHA-256 $actual, expected $otelAgentSha256. " +
                "Rerun the build to download the jar again. If you changed otelAgentVersion, set otelAgentSha256 " +
                "to the digest of that release asset."
        }
    }
}

tasks.jar {
    archiveFileName = "app.jar"
}

val stageApp by tasks.registering(Copy::class) {
    dependsOn(tasks.jar, fetchOtelAgent)
    into(imageStage)
    from(tasks.jar) { into("app") }
    from(configurations.runtimeClasspath) { into("app/libs") }
    from(otelAgentJar) { into("app/otel") }
    doLast { normaliseFileTimes(imageStage.get().dir("app").asFile) }
}

val appMount = imageStage.get().dir("app").asFile
val classPath =
    (listOf("/app/app.jar") + configurations.runtimeClasspath.get().files.map { "/app/libs/${it.name}" }.sorted())
        .joinToString(":")
val agentFlag = "-javaagent:/app/otel/opentelemetry-javaagent.jar"

fun dockerJava(vararg javaArgs: String) =
    listOf(
        "docker", "run", "--rm", "--user", "65532",
        "--volume", "$appMount:/app",
        graalvmBase,
        "java", agentFlag,
    ) + javaArgs

val aotTraining by tasks.registering(Exec::class) {
    dependsOn(stageApp)
    val aotDir = imageStage.get().dir("app/aot").asFile
    doFirst {
        aotDir.mkdirs()
        Files.setPosixFilePermissions(aotDir.toPath(), PosixFilePermissions.fromString("rwxrwxrwx"))
    }
    commandLine(
        dockerJava(
            "-Dotel.javaagent.enabled=false",
            "-XX:AOTCacheOutput=/app/aot/app.aot",
            "-Dspring.context.exit=onRefresh",
            "-Dotel.sdk.disabled=true",
            "-cp", classPath,
            "dev.kore.agentruntime.ApplicationKt",
        ),
    )
}

val aotVerify by tasks.registering(Exec::class) {
    dependsOn(aotTraining)
    doFirst {
        check(File(appMount, "aot/app.aot").isFile) {
            "the training run wrote no AOT cache at build/image/app/aot/app.aot. Read the output of the " +
                "aotTraining task for its cause, fix it, then rerun the build."
        }
    }
    commandLine(
        dockerJava(
            "-XX:AOTCache=/app/aot/app.aot",
            "-XX:AOTMode=on",
            "-Dspring.context.exit=onRefresh",
            "-Dotel.sdk.disabled=true",
            "-cp", classPath,
            "dev.kore.agentruntime.ApplicationKt",
        ),
    )
}

val programPath = "/app/bin/kubectl-ate"
val programCommandVariable = "AGENTRUNTIME_SUBSTRATE_COMMAND"
val licencePath = "/app/licenses/kubectl-ate"

val extraStage = layout.buildDirectory.dir("extra")
val stageExtras by tasks.registering(Copy::class) {
    dependsOn(aotVerify, "fetchKubectlAte", "fetchKubectlAteGoLicence")
    dependsOn("stageKubectlAteLicences", "checkKubectlAteLicences")
    into(extraStage)
    from(imageStage.map { it.file("app/app.jar") })
    from(imageStage.map { it.dir("app/otel") }) { into("otel") }
    from(imageStage.map { it.dir("app/aot") }) { into("aot") }
    doLast { normaliseFileTimes(extraStage.get().asFile) }
}

jib {
    from {
        image = graalvmBase
    }
    container {
        mainClass = "dev.kore.agentruntime.ApplicationKt"
        user = "65532"
        filesModificationTime = imageFileTime
        ports = listOf("8080")
        environment = mapOf(programCommandVariable to programPath)
        labels.set(mapOf("org.opencontainers.image.source" to "https://github.com/corekraft/kore"))
        entrypoint = listOf(
            "java",
            "-javaagent:/app/otel/opentelemetry-javaagent.jar",
            "-XX:AOTCache=/app/aot/app.aot",
            "-cp", classPath,
            "dev.kore.agentruntime.ApplicationKt",
        )
    }
    extraDirectories {
        paths {
            path {
                setFrom(extraStage.get().asFile)
                into = "/app"
            }
            path {
                setFrom(programDirectory)
                into = "/app/bin"
            }
            path {
                setFrom(licenceDirectory)
                into = licencePath
            }
            path {
                setFrom(goLicenceDirectory)
                into = "$licencePath/go"
            }
        }
        permissions.set(mapOf(programPath to "755"))
    }
}

fun tasksBefore(task: Task): Set<String> =
    task.taskDependencies.getDependencies(task).flatMap { tasksBefore(it) + it.name }.toSet()

tasks.test {
    val program = tasks.named("fetchKubectlAte").get().outputs.files.singleFile
    val layer = jib.extraDirectories.paths.single { it.into == "/app/bin" }.from
    mapOf(
        "programVersion" to programVersion,
        "programSource" to programSource,
        "programSha256" to programSha256,
        "programFile" to program.absolutePath,
        "programLayer" to layer.toString(),
        "licenceSource" to licenceSource,
        "licenceDirectory" to licenceDirectory.absolutePath,
        "licenceLayer" to jib.extraDirectories.paths.single { it.into == licencePath }.from.toString(),
        "licenceSha256" to licenceSha256,
        "goLicenceFile" to tasks.named("fetchKubectlAteGoLicence").get().outputs.files.singleFile.absolutePath,
        "goLicenceLayer" to
            jib.extraDirectories.paths.singleOrNull { it.into == "$licencePath/go" }?.from?.toString().orEmpty(),
        "goVersion" to programGoVersion,
        "programPermissions" to jib.extraDirectories.permissions.get()[programPath],
        "user" to jib.container.user,
        "commandVariable" to programCommandVariable,
        "command" to jib.container.environment[programCommandVariable],
        "gradleHome" to gradle.gradleHomeDir,
        "tasksBeforeJib" to tasksBefore(tasks.named("jib").get()).joinToString(" "),
        "tasksBeforeJibDockerBuild" to tasksBefore(tasks.named("jibDockerBuild").get()).joinToString(" "),
    ).forEach { (name, value) -> systemProperty("image.$name", "$value") }
}

tasks.named("jib") { dependsOn(stageExtras) }
tasks.named("jibDockerBuild") { dependsOn(stageExtras) }
