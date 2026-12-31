package dev.kore.lanes.sandboxask

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn

class FlagGatedSandboxAskPort(
    private val flags: FlagSource,
    private val selectPort: () -> SandboxAskPort,
) : SandboxAskPort {
    private var chosen: SandboxAskPort? = null

    override fun ask(key: String, request: SandboxAskRequest): SandboxAskResult {
        if (!isOn(CLAIMS_FLAG, flags)) return disabledAsk()
        return current().ask(key, request)
    }

    override fun release(sandboxId: String): SandboxReleaseResult {
        if (!isOn(CLAIMS_FLAG, flags)) return disabledRelease(sandboxId)
        return current().release(sandboxId)
    }

    @Synchronized
    private fun current(): SandboxAskPort =
        chosen ?: selectPort().also { chosen = it }

    private fun disabledAsk() =
        SandboxAskResult.Refused(
            code = "not-enabled",
            message = "The flag lanes-claims is off, so Lanes cannot ask for a sandbox.",
            next = "Turn the flag lanes-claims on, then send the claim again with the same Idempotency-Key.",
        )

    private fun disabledRelease(sandboxId: String) =
        SandboxReleaseResult.Refused(
            code = "not-enabled",
            message = "The flag lanes-claims is off, so Lanes cannot release sandbox $sandboxId.",
            next = "Turn the flag lanes-claims on, then release sandbox $sandboxId again.",
        )

    private companion object {
        const val CLAIMS_FLAG = "lanes-claims"
    }
}
