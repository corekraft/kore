package dev.kore.agentruntime.flags

import dev.kore.agentruntime.config.AgentRuntimeConfiguration
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.nio.file.Files
import java.nio.file.Path
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class FlaggerSourceTest {
    @TempDir
    lateinit var directory: Path

    private val on = """{"key":"$SANDBOX_API","value":true,"reason":"TARGETING_MATCH","variant":"on"}"""

    private fun keyFile(key: String): String = Files.writeString(directory.resolve("key"), key).toString()

    private fun source(baseUrl: String, keyFile: String = ""): FlagSource = AgentRuntimeConfiguration().flagSource(
        AgentRuntimeSettings(
            sizes = AgentRuntimeSettings.Sizes(
                AgentRuntimeSettings.Dimensions(4, 4),
                AgentRuntimeSettings.Dimensions(4, 6),
            ),
            warmPool = 0,
            quotas = emptyMap(),
            quotasDefault = 0,
            expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
            links = AgentRuntimeSettings.Links("", ""),
            kubernetes = AgentRuntimeSettings.Kubernetes("", ""),
            pod = AgentRuntimeSettings.Pod("", "", ""),
            flagger = AgentRuntimeSettings.Flagger(baseUrl, keyFile),
        ),
    )

    @Test
    fun `with no address the service reads flags yaml`() {
        assertInstanceOf(FlagManifest::class.java, source(""))
    }

    @Test
    fun `with an address the service asks Flagger, with the key of the file as the bearer token`() {
        StubOfrepServer().use { stub ->
            stub.record(SANDBOX_API, 200, on)
            (source(stub.baseUrl, keyFile("key-1\n")) as FlaggerSource).use { flags ->
                assertTrue(flags.isOn(SANDBOX_API, "session-1"))
                assertFalse(flags.isOn("agent-runtime.other", "session-1"))
            }

            assertEquals(listOf("Bearer key-1", "Bearer key-1"), stub.sentAuthorizations)
        }
    }

    @Test
    fun `an address with no key file or an empty one stops the start with the reason`() {
        val missing = directory.resolve("none").toString()

        listOf(missing to "cannot be read", keyFile(" ") to "is empty").forEach { (file, reason) ->
            val failure = assertThrows(IllegalStateException::class.java) { source("http://127.0.0.1:1", file) }
            assertTrue(reason in failure.message.orEmpty(), failure.message)
        }
    }

    @Test
    fun `a key with a character that a header refuses stops the start, and no error holds the key`() {
        listOf("secret-1\nsecret-2", "\uFEFFsecret-1", "secret-1 secret-2", "secret-1\u0000", "secret-\u00e9").forEach { key ->
            StubOfrepServer().use { stub ->
                val failure = assertThrows(IllegalStateException::class.java) {
                    (source(stub.baseUrl, keyFile(key)) as FlaggerSource).use { it.isOn(SANDBOX_API, "session-1") }
                }

                assertTrue("a character that is not allowed" in failure.message.orEmpty(), failure.message)
                assertFalse("secret-" in failure.stackTraceToString())
                assertEquals(0, stub.calls)
            }
        }
    }
}
