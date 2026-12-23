package dev.kore.agentruntime.config

import dev.kore.agentruntime.sandbox.SandboxExpired
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`

class ServiceSandboxesTest {
    private val service = mock(SandboxService::class.java)
    private val sandboxes = ServiceSandboxes(service)

    @Test
    fun `counts the start of a ticket as use of the agent sandbox, for its idle end`() {
        sandboxes.countAsWork("s1")

        verify(service).touch("s1")
    }

    @Test
    fun `calls an agent sandbox gone when it is not found or has expired`() {
        `when`(service.get("lost")).thenThrow(SandboxNotFound("lost"))
        `when`(service.get("old")).thenThrow(SandboxExpired())

        assertEquals(listOf(true, true), listOf("lost", "old").map(sandboxes::isGone))
    }
}
