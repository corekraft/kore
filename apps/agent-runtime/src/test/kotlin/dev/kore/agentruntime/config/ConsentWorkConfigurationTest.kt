package dev.kore.agentruntime.config

import dev.kore.agentruntime.access.PersonValues
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

private const val CONSENT_TEXT = """{"number": 1, "person": "made-up-person", "sandbox": "sbx-1",
 "clients": ["agent-nonprod-lane"], "queue": "made-up-queue",
 "start": "2027-01-10T09:00:00Z", "end": "2027-01-11T09:00:00Z", "maxTickets": 10}"""

private val clock: Clock = Clock.fixed(Instant.parse("2027-01-10T10:00:00Z"), ZoneOffset.UTC)

private fun settings(consentFile: String, records: String): AgentRuntimeSettings = AgentRuntimeSettings(
    sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(2, 4), AgentRuntimeSettings.Dimensions(4, 8)),
    warmPool = 0,
    quotas = mapOf("factory" to 5),
    quotasDefault = 0,
    expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
    links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
    kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
    pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
    consentFile = consentFile,
    substrate = AgentRuntimeSettings.Substrate(records = records),
)

class ConsentWorkConfigurationTest {
    @TempDir
    lateinit var directory: Path

    private fun consentFile(text: String = CONSENT_TEXT): String = directory.resolve("consent.json").also { Files.writeString(it, text) }.toString()

    @Test
    fun `builds no consent work when no consent file is set`() {
        val work = AgentRuntimeConfiguration().consentWork(settings("", ""), clock, PersonValues("kore-terminal", "made-up-person"))

        assertNull(work)
    }

    @Test
    fun `refuses a consent that names a person other than the configured person, and names neither person in the message`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            AgentRuntimeConfiguration().consentWork(
                settings(consentFile(), directory.toString()),
                clock,
                PersonValues("kore-terminal", "someone-else"),
            )
        }

        val message = checkNotNull(failure.message)
        assertFalse(message.contains("made-up-person") || message.contains("someone-else"), "The startup message names a person: $message")
        assertTrue(message.contains("agent-runtime.person"), "The message does not name the setting to fix: $message")
    }

    @Test
    fun `refuses a consent when the substrate records directory is not set, and names the setting`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            AgentRuntimeConfiguration().consentWork(
                settings(consentFile(), ""),
                clock,
                PersonValues("kore-terminal", "made-up-person"),
            )
        }

        assertTrue(checkNotNull(failure.message).contains("agent-runtime.substrate.records"), "The message does not name the setting: ${failure.message}")
    }

    @Test
    fun `builds the consent work of the consent that names the configured person`() {
        val work = AgentRuntimeConfiguration().consentWork(
            settings(consentFile(), directory.toString()),
            clock,
            PersonValues("kore-terminal", "made-up-person"),
        )

        assertTrue(checkNotNull(work).names("agent-nonprod-lane"))
        assertEquals(false, work.names("kore-terminal"))
    }

    @Test
    fun `refuses a consent file that is not a consent, and names the setting`() {
        val failure = assertThrows(IllegalStateException::class.java) {
            AgentRuntimeConfiguration().consentWork(
                settings(consentFile(text = ""), directory.toString()),
                clock,
                PersonValues("kore-terminal", "made-up-person"),
            )
        }

        assertTrue(checkNotNull(failure.message).contains(directory.resolve("consent.json").toString()), "The message does not name the file: ${failure.message}")
    }
}
