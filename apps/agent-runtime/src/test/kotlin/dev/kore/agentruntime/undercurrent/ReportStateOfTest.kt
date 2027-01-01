package dev.kore.agentruntime.undercurrent

import dev.kore.agentruntime.sandbox.RunState
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.work.WorkState
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class ReportStateOfTest {
    @Test
    fun `a warm sandbox that no one holds is not reported`() {
        assertNull(reportStateOf(SandboxState.WARM, RunState.RUNNING, null))
    }

    @Test
    fun `an archiving sandbox sends nothing new`() {
        assertNull(reportStateOf(SandboxState.ARCHIVING, RunState.RUNNING, WorkState.WORKING))
    }

    @Test
    fun `a gone sandbox is reported as ended`() {
        assertEquals(ReportState.ENDED, reportStateOf(SandboxState.GONE, RunState.RUNNING, WorkState.CHECKED))
    }

    @Test
    fun `a suspended run is reported as suspended`() {
        assertEquals(ReportState.SUSPENDED, reportStateOf(SandboxState.HELD, RunState.SUSPENDED, WorkState.WORKING))
    }

    @Test
    fun `a held sandbox with no work yet is reported as waiting`() {
        assertEquals(ReportState.WAITING, reportStateOf(SandboxState.HELD, RunState.RUNNING, null))
    }

    @Test
    fun `each work state keeps its word`() {
        val words = WorkState.entries.associateWith { state ->
            reportStateOf(SandboxState.HELD, RunState.RUNNING, state)?.word
        }

        assertEquals(
            mapOf(
                WorkState.WORKING to "working",
                WorkState.WAITING to "waiting",
                WorkState.CHECKED to "checked",
                WorkState.REFUSED to "refused",
                WorkState.FAILED to "failed",
            ),
            words,
        )
    }
}
