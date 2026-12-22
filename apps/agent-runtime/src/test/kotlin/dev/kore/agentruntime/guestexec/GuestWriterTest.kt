package dev.kore.agentruntime.guestexec

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.context.ConfigurableApplicationContext

class GuestWriterTest {
    private fun startService(vararg arguments: String): ConfigurableApplicationContext =
        SpringApplicationBuilder(Application::class.java).run("--server.port=0", *arguments)

    private fun startFailure(chunkBytes: Int): String {
        val failure =
            assertThrows(Exception::class.java) {
                startService("--agent-runtime.guest-exec-stdin-chunk-bytes=$chunkBytes").close()
            }
        return generateSequence<Throwable>(failure) { it.cause }.last().message.orEmpty()
    }

    @Test
    fun `the chunk size is 60000 bytes by default`() {
        startService().use {
            assertEquals(60000, it.getBean(AgentRuntimeSettings::class.java).guestExecStdinChunkBytes)
        }
    }

    @Test
    fun `the service starts with a chunk size of 65535 bytes`() {
        startService("--agent-runtime.guest-exec-stdin-chunk-bytes=65535").use {
            assertEquals(65535, it.getBean(AgentRuntimeSettings::class.java).guestExecStdinChunkBytes)
        }
    }

    @Test
    fun `a chunk size of 65536 bytes fails the start of the service and names the limit`() {
        assertEquals(
            "agent-runtime.guest-exec-stdin-chunk-bytes is 65536. Set it from 1 to 65535.",
            startFailure(65536),
        )
    }

    @Test
    fun `a chunk size of 0 bytes fails the start of the service`() {
        assertEquals(
            "agent-runtime.guest-exec-stdin-chunk-bytes is 0. Set it from 1 to 65535.",
            startFailure(0),
        )
    }
}
