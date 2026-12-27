package dev.kore.agentruntime

import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ResultsPort
import dev.kore.agentruntime.sandbox.SandboxService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.ApplicationContext

@SpringBootTest
class ArchiveAdapterWiringTest {
    @Autowired
    lateinit var context: ApplicationContext

    @Test
    fun `the service as it ships wires no archive adapter`() {
        assertEquals(0, context.getBeansOfType(ArchivePort::class.java).size)
    }

    @Test
    fun `the service as it ships wires no results adapter`() {
        assertEquals(0, context.getBeansOfType(ResultsPort::class.java).size)
    }

    @Test
    fun `the sandbox service as it ships reports that neither adapter is set`() {
        assertFalse(context.getBean(SandboxService::class.java).archiveOrResultsSet)
    }
}
