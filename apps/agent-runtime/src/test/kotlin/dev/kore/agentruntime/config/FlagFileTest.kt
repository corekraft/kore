package dev.kore.agentruntime.config

import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import dev.kore.agentruntime.Application
import dev.kore.agentruntime.flags.CALLER_TOKENS
import dev.kore.agentruntime.flags.FlagManifest
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.flags.TICKET_WORK_LANES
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
    fun `a declared file that names an unknown flag starts and writes one warning line for each unknown flag`() {
        val logger = LoggerFactory.getLogger(FlagManifest::class.java) as Logger
        val warnings = ListAppender<ILoggingEvent>().apply { start() }
        logger.addAppender(warnings)
        val path = file(
            """{"flags":{"agent-runtime.sandbox-apy":true,"agent-runtime.started-now":false}}""",
        )
        try {
            source(path.toString())
        } finally {
            logger.detachAppender(warnings)
        }

        assertEquals(2, warnings.list.size)
        warnings.list.forEach { assertEquals(Level.WARN, it.level) }
        val messages = warnings.list.map { it.formattedMessage }
        assertTrue(messages.any { "agent-runtime.sandbox-apy" in it && path.toString() in it }, messages.toString())
        assertTrue(messages.any { "agent-runtime.started-now" in it && path.toString() in it }, messages.toString())
    }

    @Test
    fun `an unknown flag in the declared file turns on no behaviour`() {
        val flags = source(
            file("""{"flags":{"agent-runtime.sandbox-apy":true,"agent-runtime.start-waits-typo":true}}""").toString(),
        )

        assertFalse(flags.isOn(SANDBOX_API, "session-1"))
        assertFalse(flags.isOn("agent-runtime.sandbox-apy", "session-1"))
        assertFalse(flags.isOn("agent-runtime.start-waits-typo", "session-1"))
    }

    @Test
    fun `a declared file with a value that is not true or false stops the start and names the flag`() {
        listOf(SANDBOX_API, "agent-runtime.start-waits-typo").forEach { flag ->
            listOf(""""true"""", "1", "null").forEach { value ->
                val message = refusal(file("""{"flags":{"$flag":$value}}""").toString())

                assertTrue(flag in message, message)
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
    fun `an older service starts with the present flag file and warns of the flag that it does not know`() {
        val older = FlagManifest.parse(
            """{"flags":[${
                FlagManifest.bundled().names.filter { it != TICKET_WORK_LANES }.joinToString(",") {
                    """{"name":"$it","default":false}"""
                }
            }]}""",
        )
        val present = Path.of("../../infra/environments/nonprod/flags/agent-runtime.json")
        val logger = LoggerFactory.getLogger(FlagManifest::class.java) as Logger
        val warnings = ListAppender<ILoggingEvent>().apply { start() }
        logger.addAppender(warnings)
        val flags = try {
            older.overriddenBy(present)
        } finally {
            logger.detachAppender(warnings)
        }

        val warning = warnings.list.single()
        assertEquals(Level.WARN, warning.level)
        assertTrue(TICKET_WORK_LANES in warning.formattedMessage, warning.formattedMessage)
        assertTrue(present.toString() in warning.formattedMessage, warning.formattedMessage)
        assertTrue(flags.isOn(SUBSTRATE, "session-1"))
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
