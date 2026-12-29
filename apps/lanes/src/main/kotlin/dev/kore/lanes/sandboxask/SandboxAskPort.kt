package dev.kore.lanes.sandboxask

data class SandboxAskRequest(
    val lane: String,
    val product: String,
    val idea: String,
    val live: Boolean,
)

sealed interface SandboxAskResult {
    data class Done(val sandbox: String) : SandboxAskResult

    data class Refused(
        val code: String,
        val message: String,
        val next: String = "",
    ) : SandboxAskResult
}

sealed interface SandboxReleaseResult {
    data object Done : SandboxReleaseResult

    data class Refused(val code: String, val message: String, val next: String = "") : SandboxReleaseResult
}

interface SandboxAskPort {
    fun ask(key: String, request: SandboxAskRequest): SandboxAskResult

    fun release(sandboxId: String): SandboxReleaseResult =
        SandboxReleaseResult.Refused(
            code = "sandbox-release-refused",
            message = "This sandbox port releases no sandbox $sandboxId.",
        )
}
