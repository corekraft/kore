package dev.kore.lanes.sandboxask

data class SandboxAskRequest(
    val suborg: String,
    val lane: String,
    val product: String,
    val idea: String,
    val holder: String,
    val live: Boolean,
)

sealed interface SandboxAskResult {
    data class Done(val sandbox: String) : SandboxAskResult

    data class Refused(val code: String, val message: String) : SandboxAskResult
}

interface SandboxAskPort {
    fun ask(key: String, request: SandboxAskRequest): SandboxAskResult
}
