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

    private fun gradle(project: Path, script: String, vararg arguments: String): Pair<Int, String> {
        Files.writeString(project.resolve("settings.gradle.kts"), "")
        Files.writeString(
            project.resolve("build.gradle.kts"),
            "apply(from = \"${Path.of(script).toAbsolutePath()}\")\n" +
                "if (extra.has(\"kubectlAteSource\")) {\n" +
                "    val shownSource = extra[\"kubectlAteSource\"]\n" +
                "    val shownSha256 = extra[\"kubectlAteSha256\"]\n" +
                "    tasks.register(\"showKubectlAte\") {\n" +
                "        doLast { println(\"kubectl-ate=\" + shownSource + \" \" + shownSha256) }\n" +
                "    }\n" +
                "}\n",
        )
        val log = project.resolve("gradle.log")
        val builder = ProcessBuilder(
            "${built("gradleHome")}/bin/gradle", "--no-daemon", "--offline", "-p", project.toString(), *arguments,
        ).redirectErrorStream(true).redirectOutput(log.toFile())
        builder.environment()["JAVA_HOME"] = System.getProperty("java.home")
        val build = builder.start()
        if (!build.waitFor(5, TimeUnit.MINUTES)) build.destroyForcibly()
        return build.waitFor() to Files.readString(log)
    }

    private fun write(file: Path, text: String) {
        Files.createDirectories(file.parent)
        Files.writeString(file, text)
    }

    @Test
    fun `the image holds the program of the pinned release, and user 65532 can run it`() {
        val release = "https://github.com/agent-substrate/substrate/releases/download/${built("programVersion")}"
        val os = System.getProperty("os.name")
        val cpu = System.getProperty("os.arch")
        val asset = when {
            os.startsWith("Mac") -> if (cpu in setOf("aarch64", "arm64")) "darwin-arm64" else "darwin-amd64"
            else -> "linux-amd64"
        }

        assertEquals("$release/kubectl-ate-$asset", built("programSource"))
        assertEquals(built("programFile"), "${built("programLayer")}/kubectl-ate")
        assertEquals("755", built("programPermissions"))
        assertEquals("65532", built("user"))
    }

    @Test
    fun `each supported host picks the kubectl-ate file and digest of its own OS and CPU`(@TempDir project: Path) {
        val release = "https://github.com/agent-substrate/substrate/releases/download/${built("programVersion")}"
        val cases = listOf(
            listOf("Mac OS X", "aarch64", "kubectl-ate-darwin-arm64", "8cc3c176094a0f5654f961a357666286496032720862b690f69065e5f9a5f25d"),
            listOf("Mac OS X", "x86_64", "kubectl-ate-darwin-amd64", "1491a704dbf2d28afc61edcd82b2c2debed9116d32dd54eadbb5982e134de58a"),
            listOf("Linux", "amd64", "kubectl-ate-linux-amd64", "249ad8d16424c61bc03a941f47212de70288a212407b95084d058532bced320e"),
        )

        cases.forEachIndexed { index, (os, cpu, asset, digest) ->
            val folder = project.resolve("host-$index")
            Files.createDirectories(folder)
            val (exit, output) = gradle(
                folder, "kubectl-ate.gradle.kts", "showKubectlAte",
                "-PkubectlAteOs=$os", "-PkubectlAteArch=$cpu",
            )

            assertEquals(0, exit, output)
            assertTrue(output.lines().contains("kubectl-ate=$release/$asset $digest"), output)
        }
    }

    @Test
    fun `a macOS download is checked against the pinned digest of the macOS file`(@TempDir project: Path) {
        val other = project.resolve("other")
        Files.writeString(other, "not the program")
        val actual = MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(other))
            .joinToString("") { "%02x".format(it) }

        val (exit, output) = gradle(
            project, "kubectl-ate.gradle.kts", "fetchKubectlAte",
            "-PkubectlAteSource=${other.toUri()}",
            "-PkubectlAteOs=Mac OS X", "-PkubectlAteArch=aarch64",
        )

        assertEquals(1, exit, output)
        assertTrue(
            "has SHA-256 $actual, expected 8cc3c176094a0f5654f961a357666286496032720862b690f69065e5f9a5f25d." in output,
            output,
        )
        assertTrue("kubectl-ate-darwin-arm64.sha256" in output, output)
        assertFalse(Files.exists(project.resolve("build/kubectl-ate/kubectl-ate")))
    }

    @Test
    fun `the image holds the licence files of the release that its program comes from`() {
        val release = Files.readString(Path.of("../../infra/charts/platform-substrate/upstream.json"))
        fun recorded(name: String) = Regex("\"$name\": \"([^\"]+)\"").find(release)?.groupValues?.get(1)

        assertEquals(
            built("programVersion"),
            recorded("tag"),
            "Move infra/charts/platform-substrate/upstream and kubectlAteVersion to the same Agent Substrate release.",
        )
        assertEquals(
            "https://codeload.github.com/agent-substrate/substrate/tar.gz/${recorded("commit")}",
            built("licenceSource"),
        )
        assertEquals(built("licenceDirectory"), built("licenceLayer"))
        assertEquals(built("goLicenceFile"), "${built("goLicenceLayer")}/LICENSE")
    }

    @Test
    fun `each image build downloads the program and its licence files, and checks them, first`() {
        val needed = listOf(
            "fetchKubectlAte", "fetchKubectlAteGoLicence", "stageKubectlAteLicences", "checkKubectlAteLicences",
        )

        listOf("tasksBeforeJib", "tasksBeforeJibDockerBuild").forEach {
            assertEquals(emptyList<String>(), needed - built(it).split(" ").toSet(), "image.$it is ${built(it)}.")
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
        val actual = MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(other))
            .joinToString("") { "%02x".format(it) }

        val (exit, output) = gradle(
            project, "kubectl-ate.gradle.kts", "fetchKubectlAte", "-PkubectlAteSource=${other.toUri()}",
        )

        assertEquals(1, exit, output)
        assertTrue("has SHA-256 $actual, expected ${built("programSha256")}." in output, output)
        assertFalse(Files.exists(project.resolve("build/kubectl-ate/kubectl-ate")))
    }

    @Test
    fun `licence files that differ from the pinned ones stop the build, and none is kept`(@TempDir project: Path) {
        write(project.resolve("source/substrate/LICENSE"), "not the licence")
        val archive = project.resolve("source.tar.gz")
        val tar = ProcessBuilder("tar", "-czf", "$archive", "-C", "${project.resolve("source")}", "substrate").start()
        assertEquals(0, tar.waitFor())

        val (exit, output) = gradle(
            project, "kubectl-ate-licences.gradle.kts",
            "stageKubectlAteLicences", "-PkubectlAteSourceArchive=${archive.toUri()}",
        )

        assertEquals(1, exit, output)
        assertTrue("expected ${built("licenceSha256")}." in output, output)
        assertFalse(Files.exists(project.resolve("build/kubectl-ate-licences")))
    }

    @Test
    fun `a Go licence that differs from the pinned one stops the build, and none is kept`(@TempDir project: Path) {
        val other = project.resolve("other")
        Files.writeString(other, "not the licence")
        val actual = MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(other))
            .joinToString("") { "%02x".format(it) }

        val (exit, output) = gradle(
            project, "kubectl-ate-licences.gradle.kts",
            "fetchKubectlAteGoLicence", "-PgoLicenceSource=${other.toUri()}",
        )

        assertEquals(1, exit, output)
        assertTrue("has SHA-256 $actual, expected " in output, output)
        assertTrue("set goLicenceSha256 to the digest of that file." in output, output)
        assertFalse(Files.exists(project.resolve("build/kubectl-ate-go-licence/LICENSE")))
    }

    @Test
    fun `a program that names no linked module stops the build`(@TempDir project: Path) {
        write(project.resolve("build/kubectl-ate/kubectl-ate"), "path\tx\n" + built("goVersion"))

        val (exit, output) = gradle(project, "kubectl-ate-licences.gradle.kts", "checkKubectlAteLicences")

        assertEquals(1, exit, output)
        assertTrue("names no linked module. Run fetchKubectlAte" in output, output)
    }

    @Test
    fun `a program that links a module with no licence file stops the build and names that module`(
        @TempDir project: Path,
    ) {
        write(
            project.resolve("build/kubectl-ate/kubectl-ate"),
            "path\tx\ndep\texample.com/own\tv1\ndep\texample.com/own/v2\tv2\ndep\texample.org/bare\tv1\n" +
                "dep\texample.org/outer\tv1\ndep\texample.org/outer/nested\tv1\n" +
                built("goVersion"),
        )
        write(project.resolve("build/kubectl-ate-licences/_LICENSES/example.com/own/LICENSE"), "text")
        write(project.resolve("build/kubectl-ate-licences/_LICENSES/example.org/bare/README.md"), "text")
        write(project.resolve("build/kubectl-ate-licences/_LICENSES/example.org/outer/nested/LICENSE"), "text")

        val (exit, output) = gradle(project, "kubectl-ate-licences.gradle.kts", "checkKubectlAteLicences")

        assertEquals(1, exit, output)
        assertTrue("no licence file in the image: example.org/bare, example.org/outer. " in output, output)
        assertTrue("infra/charts/platform-substrate/upstream.json" in output, output)
        assertTrue(
            "add a pinned licence file for the named module to the licence directory at " +
                "_LICENSES/<module path>/LICENSE, with source and SHA-256, as for Go" in output,
            output,
        )
    }

    @Test
    fun `a program built with a different Go release stops the build`(@TempDir project: Path) {
        write(project.resolve("build/kubectl-ate/kubectl-ate"), "path\tx\ndep\texample.com/own\tv1\ngo1.0")
        write(project.resolve("build/kubectl-ate-licences/_LICENSES/example.com/own/LICENSE"), "text")

        val (exit, output) = gradle(project, "kubectl-ate-licences.gradle.kts", "checkKubectlAteLicences")

        assertEquals(1, exit, output)
        assertTrue("is not built with ${built("goVersion")}" in output, output)
    }
}
