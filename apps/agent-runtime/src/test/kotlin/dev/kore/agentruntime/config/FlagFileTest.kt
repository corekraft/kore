package dev.kore.agentruntime.config

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import dev.kore.agentruntime.Application
import dev.kore.agentruntime.flags.CALLER_TOKENS
import dev.kore.agentruntime.flags.FlagManifest
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.GRANTS
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Files
import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.slf4j.LoggerFactory
import org.springframework.boot.builder.SpringApplicationBuilder

class FlagFileTest {
    @TempDir
    lateinit var directory: Path

    private fun file(text: String): Path = directory.resolve("flags.json").also { Files.writeString(it, text) }

    private fun source(flagsFile: String, flagger: String = ""): FlagSource =
        AgentRuntimeConfiguration().flagSource(
            AgentRuntimeSettings(
                sizes = AgentRuntimeSettings.Sizes(
                    AgentRuntimeSettings.Dimensions(4, 4),
                    AgentRuntimeSettings.Dimensions(4, 6),
                ),
                warmPool = 0,
                quotas = emptyMap(),
                quotasDefault = 0,
                expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
                links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
                kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
                pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
                flagger = AgentRuntimeSettings.Flagger(baseUrl = flagger),
                flagsFile = flagsFile,
            ),
        )

    private fun refusal(flagsFile: String): String =
        assertThrows(IllegalStateException::class.java) { source(flagsFile) }.message.orEmpty()

    @Test
    fun `with no declared file each flag of the service is off`() {
        val flags = source("")

        assertFalse(flags.isOn(SANDBOX_API, "session-1"))
        assertFalse(flags.isOn(SUBSTRATE, "session-1"))
        assertFalse(flags.isOn(CALLER_TOKENS, "session-1"))
    }

    @Test
    fun `a declared file states the value of each flag it names, and each other flag keeps its default`() {
        val flags = source(file("""{"flags":{"$SUBSTRATE":true}}""").toString())

        assertTrue(flags.isOn(SUBSTRATE, "session-1"))
        assertFalse(flags.isOn(SANDBOX_API, "session-1"))
    }

    @Test
    fun `a declared file that is missing or cannot be read stops the start and names the path`() {
        listOf(directory.resolve("absent.json"), directory).forEach { path ->
            val message = refusal(path.toString())

            assertTrue(path.toString() in message, message)
            assertTrue("agent-runtime.flags-file" in message, message)
        }
    }

    @Test
    fun `an unknown or mistyped name falls back to the default, so with the warning flag off or absent the start refuses as main did`() {
        val reason = "an unknown or mistyped name falls back to the default. The default must be the closed state."
        listOf(
            """{"flags":{"agent-runtime.sandbox-apy":true}}""",
            """{"flags":{"agent-runtime.sandbox-apy":true,"agent-runtime.unknown-flags-warn":false}}""",
            """{"flags":{"agent-runtime.unknown-flags-warn":false,"agent-runtime.sandbox-apy":true}}""",
        ).forEach { text ->
            val path = file(text)
            val expected = "The flag file $path names agent-runtime.sandbox-apy, which the service does not have. " +
                "Remove it, or use one of ${FlagManifest.bundled().names.joinToString()}."

            val message = refusal(path.toString())

            assertEquals(expected, message, reason)
        }
    }

    @Test
    fun `with the warning flag on in the same file before or after the unknown name the service starts logs one warning and keeps the unknown name out of the names`() {
        listOf(
            """{"flags":{"agent-runtime.unknown-flags-warn":true,"agent-runtime.sandbox-apy":true}}""",
            """{"flags":{"agent-runtime.sandbox-apy":true,"agent-runtime.unknown-flags-warn":true}}""",
        ).forEach { text ->
            val path = file(text)
            val logger = LoggerFactory.getLogger(FlagManifest::class.java) as Logger
            val warnings = ListAppender<ILoggingEvent>().apply { start() }
            logger.addAppender(warnings)
            val flags = try {
                FlagManifest.bundled().overriddenBy(path)
            } finally {
                logger.detachAppender(warnings)
            }

            val warning = warnings.list.single()
            assertEquals(Level.WARN, warning.level)
            assertTrue("agent-runtime.sandbox-apy" in warning.formattedMessage, warning.formattedMessage)
            assertTrue(path.toString() in warning.formattedMessage, warning.formattedMessage)
            assertTrue("agent-runtime.sandbox-apy" !in flags.names, flags.names.toString())
            assertTrue("agent-runtime.unknown-flags-warn" in flags.names, flags.names.toString())
        }
    }

    @Test
    fun `an unknown flag in the declared file turns on no behaviour when the warning flag is on`() {
        val flags = source(
            file(
                """{"flags":{"agent-runtime.unknown-flags-warn":true,"agent-runtime.sandbox-apy":true,"agent-runtime.start-waits-typo":true}}""",
            ).toString(),
        )

        assertFalse(flags.isOn(SANDBOX_API, "session-1"))
        assertFalse(flags.isOn("agent-runtime.sandbox-apy", "session-1"))
        assertFalse(flags.isOn("agent-runtime.start-waits-typo", "session-1"))
    }

    @Test
    fun `a declared file with a value that is not true or false stops the start and names the flag`() {
        listOf(""""true"""", "1", "null").forEach { value ->
            val message = refusal(file("""{"flags":{"$SANDBOX_API":$value}}""").toString())

            assertTrue(SANDBOX_API in message, message)
            assertTrue("true or false" in message, message)
        }
    }

    @Test
    fun `with the warning flag on the start refuses a value that is not true or false for an unknown name too`() {
        listOf(
            """{"flags":{"agent-runtime.unknown-flags-warn":true,"agent-runtime.sandbox-apy":%s}}""",
            """{"flags":{"agent-runtime.sandbox-apy":%s,"agent-runtime.unknown-flags-warn":true}}""",
        ).forEach { shape ->
            listOf(""""true"""", "1", "null").forEach { value ->
                val message = refusal(file(shape.format(value)).toString())

                assertTrue("agent-runtime.sandbox-apy" in message, message)
                assertTrue("true or false" in message, message)
            }
        }
    }

    @Test
    fun `a declared file that is not an object of flags stops the start`() {
        listOf("", "not json", "{}", """{"flags":[]}""").forEach { text ->
            val message = refusal(file(text).toString())

            assertTrue("""{"flags":{""" in message, message)
        }
    }

    @Test
    fun `a declared file beside a Flagger address stops the start, because one source would be ignored`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            source(file("""{"flags":{}}""").toString(), flagger = "http://flagger.example")
        }

        assertTrue("not both" in failure.message.orEmpty(), failure.message)
    }

    @Test
    fun `one log line at the start names each flag and its state`() {
        val logger = LoggerFactory.getLogger(AgentRuntimeConfiguration::class.java) as Logger
        val lines = ListAppender<ILoggingEvent>().apply { start() }
        logger.addAppender(lines)
        try {
            source(file("""{"flags":{"$SUBSTRATE":true}}""").toString())
        } finally {
            logger.detachAppender(lines)
        }

        val line = lines.list.single().formattedMessage
        assertTrue(line.startsWith("flags at start: "), line)
        assertTrue("$SUBSTRATE=on" in line, line)
        assertTrue("agent-runtime.start-waits=off" in line, line)
        (FlagManifest.bundled().names - SUBSTRATE).forEach { assertTrue("$it=off" in line, line) }
    }

    @Test
    fun `the service does not start with the sandbox API on while the caller token check is off`() {
        val message = refusal(file("""{"flags":{"$SANDBOX_API":true}}""").toString())

        assertTrue(SANDBOX_API in message, message)
        assertTrue(CALLER_TOKENS in message, message)
    }

    @Test
    fun `the sandbox API and the caller token check go on together`() {
        fun manifest(api: Boolean, callers: Boolean) = FlagManifest.parse(
            """{"flags":[{"name":"$SANDBOX_API","default":$api},{"name":"$CALLER_TOKENS","default":$callers}]}""",
        )

        manifest(api = true, callers = true).requireCallerCheck()
        manifest(api = false, callers = true).requireCallerCheck()
        manifest(api = false, callers = false).requireCallerCheck()
        assertThrows(IllegalStateException::class.java) { manifest(api = true, callers = false).requireCallerCheck() }
    }

    @Test
    fun `the grants flag is named in the bundled flags and is off by default`() {
        val flags = FlagManifest.bundled()

        assertTrue(GRANTS in flags.names, flags.names.toString())
        assertFalse(flags.isOn(GRANTS, "session-1"))
    }

    @Test
    fun `each flag of flags yaml is off by default over the real apps agent-runtime flags file`() {
        val reason = "an unknown or mistyped name falls back to the default. The default must be the closed state."
        val manifest = FlagManifest.parse(Files.readString(Path.of("../../apps/agent-runtime/flags.yaml")))

        assertTrue("agent-runtime.unknown-flags-warn" in manifest.names, reason)
        assertTrue(manifest.names.isNotEmpty(), reason)
        manifest.names.forEach { name ->
            assertFalse(manifest.isOn(name, "session-1"), "$name is on by default: $reason")
        }
    }

    @Test
    fun `the service does not start when its declared flag file is missing`() {
        val failure = assertThrows(Exception::class.java) {
            SpringApplicationBuilder(Application::class.java, TestArchiveConfig::class.java)
                .run("--server.port=0", "--agent-runtime.flags-file=${directory.resolve("absent.json")}")
                .close()
        }

        val causes = generateSequence<Throwable>(failure) { it.cause }.mapNotNull { it.message }
        assertTrue(causes.any { "absent.json" in it }, failure.message)
    }
}
