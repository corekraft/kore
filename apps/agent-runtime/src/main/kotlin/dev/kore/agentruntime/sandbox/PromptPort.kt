package dev.kore.agentruntime.sandbox

fun interface PromptPort {
    fun isOpen(sandboxId: String): Boolean
}
