package dev.kore.agentruntime.api

import dev.kore.agentruntime.flags.CREDENTIAL_FILTER
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.START_WITH_WORK
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxFiles
import dev.kore.agentruntime.sandbox.SandboxRecord
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.work.TicketNotUsable
import dev.kore.agentruntime.work.TicketSource
import dev.kore.agentruntime.work.TicketSources
import java.time.Instant
import java.util.UUID
import org.hamcrest.Matchers.containsString
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class RecordingFilesCluster(private val inner: FakeSandboxCluster = FakeSandboxCluster()) : SandboxCluster by inner {
    val written = mutableListOf<SandboxFiles>()

    override fun create(spec: SandboxSpec, holder: String?, startedAt: Instant, files: SandboxFiles?): SandboxRecord {
        files?.let { written += it }
        return inner.create(spec, holder, startedAt)
    }
}

private const val WORK = """{"ticket":1234,"brief":"Fix the sign-in page.","state":"Half done."}"""

private val flagsWithWork = FlagSource { flag, _ -> flag == SANDBOX_API || flag == CREDENTIAL_FILTER || flag == START_WITH_WORK }

private fun sourceOf(title: String, body: String, reads: MutableList<Int>) = TicketSources { ticket ->
    reads += ticket
    TicketSource(title, body, "0123456789abcdef0123456789abcdef01234567", ByteArray(0))
}

private fun startWithWork(work: String = WORK, signIn: Boolean = false): String {
    val body = startBody().dropLast(1) + ",\"work\":$work}"
    return if (signIn) body.replace("\"live\":false", "\"live\":false,\"signIn\":true") else body
}

class AgentSandboxStartWorkTest {
    @Test
    fun `a start with work writes the ticket, the brief and the state into the new agent sandbox`() {
        val cluster = RecordingFilesCluster()
        val reads = mutableListOf<Int>()

        withApi(flags = flagsWithWork, cluster = cluster, sources = sourceOf("Fix the page", "The page is blank.", reads)) {
            start(startWithWork()).andExpect(status().isCreated())
        }

        assertEquals(listOf(1234), reads)
        val written = cluster.written.single()
        assertEquals("Fix the page\n\nThe page is blank.", written.ticket)
        assertEquals("Fix the sign-in page.", written.brief)
        assertEquals("Half done.", written.state)
    }

    @Test
    fun `with the flag off, a start with work answers 400 that names the flag and creates nothing`() {
        val cluster = RecordingFilesCluster()

        withApi(cluster = cluster, sources = sourceOf("Fix the page", "The page is blank.", mutableListOf())) {
            start(startWithWork())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("FIELD_INVALID"))
                .andExpect(content().string(containsString("agent-runtime.start-with-work")))
        }

        assertTrue(cluster.list("factory").isEmpty())
    }

    @Test
    fun `a start with work and signIn true answers 400 and starts nothing`() {
        val cluster = RecordingFilesCluster()

        withApi(flags = flagsWithWork, cluster = cluster, sources = sourceOf("Fix the page", "The page is blank.", mutableListOf())) {
            start(startWithWork(signIn = true))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail.field").value("work"))
        }

        assertTrue(cluster.list("factory").isEmpty())
    }

    @Test
    fun `a ticket that cannot be read starts no agent sandbox`() {
        val cluster = RecordingFilesCluster()

        withApi(flags = flagsWithWork, cluster = cluster, sources = TicketSources { throw TicketNotUsable() }) {
            start(startWithWork())
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("WORK_TICKET"))
        }

        assertTrue(cluster.list("factory").isEmpty())
        assertTrue(cluster.written.isEmpty())
    }

    @Test
    fun `a brief that holds a secret answers 400 that names the brief and does not print the secret`() {
        val cluster = RecordingFilesCluster()
        val secret = "gh" + "p_" + "a".repeat(36)

        withApi(flags = flagsWithWork, cluster = cluster, sources = sourceOf("Fix the page", "The page is blank.", mutableListOf())) {
            start(startWithWork("""{"ticket":1234,"brief":"Use $secret to log in."}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail.field").value("brief"))
                .andExpect(content().string(org.hamcrest.Matchers.not(containsString(secret))))
        }

        assertTrue(cluster.list("factory").isEmpty())
    }

    @Test
    fun `a repeat of a start with work gives the same agent sandbox and writes no file again`() {
        val cluster = RecordingFilesCluster()
        val reads = mutableListOf<Int>()
        val key = UUID.randomUUID().toString()

        withApi(flags = flagsWithWork, cluster = cluster, sources = sourceOf("Fix the page", "The page is blank.", reads)) {
            start(startWithWork(), key).andExpect(status().isCreated())
            start(startWithWork("""{"ticket":1234,"brief":"A different brief."}"""), key).andExpect(status().is2xxSuccessful())
        }

        assertEquals(listOf(1234), reads)
        assertEquals(1, cluster.written.size)
        assertEquals("Fix the sign-in page.", cluster.written.single().brief)
        assertFalse(cluster.written.any { it.brief == "A different brief." })
    }
}
