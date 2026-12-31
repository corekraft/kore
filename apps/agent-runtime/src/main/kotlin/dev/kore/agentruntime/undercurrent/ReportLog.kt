package dev.kore.agentruntime.undercurrent

interface ReportLog {
    fun warn(message: String)

    fun error(message: String, cause: Throwable)
}
