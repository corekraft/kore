package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.EndedSandbox
import dev.kore.agentruntime.sandbox.HistoryStore
import dev.kore.agentruntime.sandbox.MemoryHistory
import dev.kore.agentruntime.sandbox.NoArchiveAdapter
import dev.kore.agentruntime.sandbox.NoticeKind
import dev.kore.agentruntime.sandbox.OwnerNotice
import dev.kore.agentruntime.sandbox.PendingEnd
import dev.kore.agentruntime.sandbox.ServiceHistory
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.substrate.FakeAte
import dev.kore.agentruntime.substrate.SandboxRecordFiles
import dev.kore.agentruntime.substrate.SubstrateSandboxCluster
import java.nio.file.Path
import java.time.Instant
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.content
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

class AgentSandboxSignInTest {
    @TempDir
    lateinit var directory: Path

    private val confirming = ArchivePort { ArchiveResult.Confirmed("https://t.invalid/a", "https://t.invalid/b") }

    private val ate = FakeAte()

    private fun cluster() = SubstrateSandboxCluster(
        ate,
        AgentRuntimeSettings.Substrate(atespace = "trial-space"),
        SandboxRecordFiles(directory),
    )

    private fun withSuspendOn(check: Api.() -> Unit) =
        withApi(cluster = cluster(), suspendEnabled = true, check = check)

    @Test
    fun `a start marked for sign-in shows the mark, and a suspend of it is refused`() = withSuspendOn {
        start(startBody().dropLast(1) + ""","signIn":true}""")
            .andExpect(status().isCreated)
            .andExpect(jsonPath("$.signIn").value(true))

        mvc.perform(post("/api/v1/agent-sandboxes/sbx-1/suspend")).refuses(
            422,
            "ACTION_NOT_AVAILABLE",
            "blocked: the agent sandbox sbx-1 is marked for sign-in, and a suspend writes its memory to a " +
                "snapshot; leave it running, or stop it",
        )

        assertEquals(emptyList<String>(), ate.calls.filter { it.startsWith("suspend") })
    }

    @Test
    fun `with no archive adapter, the answer of a marked start and the list say that no archive is set`() =
        withApi(cluster = cluster(), archive = NoArchiveAdapter) {
            val note = "No archive adapter is set, so no transcript is kept, " +
                "and an agent sandbox with no mark does not start."

            start(startBody().dropLast(1) + ""","signIn":true}""")
                .andExpect(status().isCreated)
                .andExpect(jsonPath("$.archiveNote").value(note))

            mvc.perform(get("/api/v1/agent-sandboxes").param("suborg", "factory"))
                .andExpect(jsonPath("$.archiveNote").value(note))
        }

    @Test
    fun `with nothing unsaved, the list answer has no field for a history note`() = withApi(cluster = cluster()) {
        mvc.perform(get("/api/v1/agent-sandboxes").param("suborg", "factory"))
            .andExpect(status().isOk)
            .andExpect(content().string(not(containsString("historyNote"))))
    }

    private fun repeatIsRefused(first: Boolean, second: Boolean) = withApi(cluster = cluster()) {
        start(startBody().dropLast(1) + ""","signIn":$first}""", "key-a").andExpect(status().isCreated)
        val calls = ate.calls.filterNot { it.startsWith("get") }

        start(startBody().dropLast(1) + ""","signIn":$second}""", "key-a").refuses(
            409,
            "REQUEST_KEY_CONFLICT",
            "blocked: an earlier start with this Idempotency-Key has another value of signIn; " +
                "send a new Idempotency-Key",
        )

        assertEquals(calls, ate.calls.filterNot { it.startsWith("get") })
        assertEquals(listOf(first), service.list("factory").map { it.signIn })
    }

    @Test
    fun `a repeat that marks an unmarked start is refused, and no agent sandbox is made or changed`() =
        repeatIsRefused(first = false, second = true)

    @Test
    fun `a repeat that drops the mark of a start is refused, and no agent sandbox is made or changed`() =
        repeatIsRefused(first = true, second = false)

    @Test
    fun `the list tells the caller each owner notice`() = withApi(cluster = cluster(), archive = confirming) {
        start(startBody().dropLast(1) + ""","signIn":true}""").andExpect(status().isCreated)
        mvc.perform(delete("/api/v1/agent-sandboxes/sbx-1"))

        mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory"))
            .andExpect(jsonPath("$.notices[0].sandboxId").value("sbx-1"))
            .andExpect(jsonPath("$.notices[0].message").value(containsString("account settings")))
            .andExpect(jsonPath("$.ended[0].id").value("sbx-1"))
            .andExpect(jsonPath("$.ended[0].signedOut").value(false))
    }

    @Test
    fun `the list shows no ended agent sandbox to a caller who neither holds nor steers it`() {
        val history = ServiceHistory()
        val ended = EndedSandbox("sbx-9", "factory", "session-9", "a6", Instant.parse("2026-12-22T07:00:00Z"), true)
        history.ending(PendingEnd(ended, null, null))
        history.finishEnd("sbx-9")

        withApi(cluster = cluster(), notices = history) {
            mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory")).andExpect(jsonPath("$.ended.length()").value(0))
        }
    }

    @Test
    fun `a notice told through OwnerNotice is in the list of a caller who can see its agent sandbox`() {
        val notices = ServiceHistory()
        val port: OwnerNotice = notices
        withApi(cluster = cluster(), notices = notices) {
            start().andExpect(status().isCreated)

            port.tell("factory", "sbx-1", NoticeKind.SignOutFailed)
            port.tell("factory", "sbx-9", NoticeKind.SignOutFailed)

            mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory"))
                .andExpect(jsonPath("$.notices.length()").value(1))
                .andExpect(jsonPath("$.notices[0].id").value(notices.notices("factory").first().id))
                .andExpect(jsonPath("$.notices[0].message").value(containsString("could not sign out the agent sandbox sbx-1")))
        }
    }

    @Test
    fun `a start with no field signIn is not marked, and its holder suspends it`() = withSuspendOn {
        start().andExpect(status().isCreated).andExpect(jsonPath("$.signIn").value(false))

        mvc.perform(post("/api/v1/agent-sandboxes/sbx-1/suspend")).andExpect(status().isOk)
    }

    @Test
    fun `the list says that the history is not saved, so a restart loses it`() {
        val full = object : HistoryStore by MemoryHistory() {
            override fun unsaved() = true
        }

        withApi(cluster = cluster(), notices = ServiceHistory(full)) {
            mvc.perform(get("/api/v1/agent-sandboxes?suborg=factory"))
                .andExpect(jsonPath("$.historyNote").value(containsString("a restart loses")))
        }
    }
}
