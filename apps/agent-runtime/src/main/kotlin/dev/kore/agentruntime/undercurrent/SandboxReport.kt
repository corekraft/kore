package dev.kore.agentruntime.undercurrent

import java.time.Instant

enum class ReportState(val word: String) {
    WORKING("working"),
    WAITING("waiting"),
    CHECKED("checked"),
    REFUSED("refused"),
    FAILED("failed"),
    SUSPENDED("suspended"),
    ENDED("ended"),
}

data class SandboxReport(
    val observedAt: Instant,
    val product: String,
    val lane: String,
    val sandbox: String,
    val state: ReportState,
    val workLink: String,
)

data class SandboxObservation(
    val suborg: String,
    val sandbox: String,
    val product: String,
    val lane: String,
    val idea: String,
    val state: ReportState,
    val ticket: Int?,
)

sealed interface ReportAnswer {
    data object Accepted : ReportAnswer

    data class Failed(val cause: String) : ReportAnswer
}

fun interface ReportPort {
    fun send(report: SandboxReport): ReportAnswer
}

internal const val ISSUE_LINK_PREFIX = "https://github.com/corekraft/kore/issues/"
internal const val NAME_LIMIT = 40
private val NAME_SHAPE = Regex("[a-z0-9-]{1,$NAME_LIMIT}")
private val HEX_RUN = Regex("[0-9a-f]{20}")

internal fun isName(value: String): Boolean = NAME_SHAPE.matches(value) && !HEX_RUN.containsMatchIn(value)
