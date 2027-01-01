package dev.kore.agentruntime.sandbox

fun interface AlertPort {
    fun raise(message: String)
}
