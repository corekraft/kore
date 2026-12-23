package dev.kore.agentruntime

import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.source.ConfigurationPropertySources
import org.springframework.core.env.StandardEnvironment
import org.springframework.core.env.SystemEnvironmentPropertySource

class ImageProgramTest {
    private fun built(name: String): String =
        System.getProperty("image.$name").orEmpty().also {
            assertTrue(it.isNotBlank(), "The build gives no image.$name. Set it on the test task in build.gradle.kts.")
        }

    @Test
    fun `the image holds the program of the pinned release, and user 65532 can run it`() {
        val release = "https://github.com/agent-substrate/substrate/releases/download/${built("programVersion")}"

        assertEquals("$release/kubectl-ate-linux-amd64", built("programSource"))
        assertEquals(built("programFile"), "${built("programLayer")}/kubectl-ate")
        assertEquals("755", built("programPermissions"))
        assertEquals("65532", built("user"))
    }

    @Test
    fun `each image build downloads the program first`() {
        listOf("tasksBeforeJib", "tasksBeforeJibDockerBuild").forEach {
            assertTrue("fetchKubectlAte" in built(it).split(" "), "image.$it is ${built(it)}, with no fetchKubectlAte.")
        }
    }

    @Test
    fun `the service in the image runs the program that the image holds`() {
        val environment = StandardEnvironment()
        environment.propertySources.addFirst(
            SystemEnvironmentPropertySource("image-systemEnvironment", mapOf<String, Any>(built("commandVariable") to built("command"))),
        )
        ConfigurationPropertySources.attach(environment)

        val command = Binder.get(environment).bind("agent-runtime.substrate.command", String::class.java).get()

        assertEquals("/app/bin/kubectl-ate", command)
    }

    @Test
    fun `the program has the version of each approved Agent Substrate image`() {
        val approved = Path.of("../../infra/catalog/approved-images.yaml")
        val versions = Regex("ghcr\\.io/agent-substrate/substrate/[a-z-]+:(v[0-9.]+)@sha256:")
            .findAll(Files.readString(approved))
            .map { it.groupValues[1] }
            .toSet()

        assertEquals(
            setOf(built("programVersion")),
            versions,
            "Set kubectlAteVersion in kubectl-ate.gradle.kts and its checksum to the version of the Agent Substrate " +
                "images in infra/catalog/approved-images.yaml.",
        )
    }

    @Test
    fun `a download with a different checksum stops the build and keeps no program`(@TempDir project: Path) {
        val other = project.resolve("other")
        Files.writeString(other, "not the program")
        Files.writeString(project.resolve("settings.gradle.kts"), "")
        Files.writeString(
            project.resolve("build.gradle.kts"),
            "apply(from = \"${Path.of("kubectl-ate.gradle.kts").toAbsolutePath()}\")\n",
        )
        val actual = MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(other))
            .joinToString("") { "%02x".format(it) }

        val log = project.resolve("gradle.log")
        val gradle = ProcessBuilder(
            "${built("gradleHome")}/bin/gradle", "--no-daemon", "--offline", "-p", project.toString(),
            "fetchKubectlAte", "-PkubectlAteSource=${other.toUri()}",
        ).redirectErrorStream(true).redirectOutput(log.toFile())
        gradle.environment()["JAVA_HOME"] = System.getProperty("java.home")
        val build = gradle.start()
        if (!build.waitFor(5, TimeUnit.MINUTES)) build.destroyForcibly()
        val output = Files.readString(log)

        assertEquals(1, build.waitFor(), output)
        assertTrue("has SHA-256 $actual, expected ${built("programSha256")}." in output, output)
        assertFalse(Files.exists(project.resolve("build/kubectl-ate/kubectl-ate")))
    }
}
