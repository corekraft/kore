package dev.kore.agentruntime.flags

const val SANDBOX_API = "agent-runtime.sandbox-api"
const val WARM_POOL_SUBJECT = "warm-pool"

fun interface FlagSource {
    fun isOn(flag: String, subject: String): Boolean
}
