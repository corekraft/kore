package dev.kore.agentruntime.sandbox

class SandboxExpired : RuntimeException("blocked: agent sandbox expired; start a new one with harness session spawn")
