package dev.kore.agentruntime.undercurrent

class RecordingReportLog : ReportLog {
    val warnings = mutableListOf<String>()
    val errors = mutableListOf<Pair<String, Throwable>>()

    override fun warn(message: String) {
        warnings += message
    }

    override fun error(message: String, cause: Throwable) {
        errors += message to cause
    }
}
