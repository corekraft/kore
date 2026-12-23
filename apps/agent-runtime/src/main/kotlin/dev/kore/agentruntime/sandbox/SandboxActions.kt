package dev.kore.agentruntime.sandbox

open class SandboxActionFailed(message: String, val retry: Boolean = true) : RuntimeException(message)
