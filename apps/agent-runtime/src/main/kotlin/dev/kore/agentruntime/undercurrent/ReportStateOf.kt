package dev.kore.agentruntime.undercurrent

import dev.kore.agentruntime.sandbox.RunState
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.work.WorkState

fun reportStateOf(state: SandboxState, run: RunState, work: WorkState?): ReportState? =
    when {
        state == SandboxState.GONE -> ReportState.ENDED
        state == SandboxState.WARM || state == SandboxState.ARCHIVING -> null
        run == RunState.SUSPENDED -> ReportState.SUSPENDED
        work == null -> ReportState.WAITING
        else -> reportStateOfWork(work)
    }

fun reportStateOfWork(work: WorkState): ReportState =
    when (work) {
        WorkState.WORKING -> ReportState.WORKING
        WorkState.WAITING -> ReportState.WAITING
        WorkState.CHECKED -> ReportState.CHECKED
        WorkState.REFUSED -> ReportState.REFUSED
        WorkState.FAILED -> ReportState.FAILED
    }
