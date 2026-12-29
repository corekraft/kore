package dev.kore.lanes.sandboxask

data class SandboxAskCall(val key: String, val request: SandboxAskRequest)

class FakeSandboxAskPort : SandboxAskPort {
    private val recorded = mutableListOf<SandboxAskCall>()
    private val started = mutableListOf<String>()
    private val releasedIds = mutableListOf<String>()
    private var next = 1
    private var refused: SandboxAskResult.Refused? = null

    val asks: List<SandboxAskCall>
        get() = recorded.toList()

    val sandboxes: List<String>
        get() = started.toList()

    val released: List<String>
        get() = releasedIds.toList()

    fun refuse(
        code: String = "sandbox-ask-refused",
        message: String = "The fake sandbox service refused the ask.",
        next: String = "",
    ) {
        refused = SandboxAskResult.Refused(code, message, next)
    }

    fun allow() {
        refused = null
    }

    override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult {
        recorded += SandboxAskCall(key, request)
        refused?.let { return it }
        val sandbox = "sbx-${next++}"
        started += sandbox
        return SandboxAskResult.Done(sandbox)
    }

    override fun release(sandboxId: String): SandboxReleaseResult {
        releasedIds += sandboxId
        return SandboxReleaseResult.Done
    }
}
