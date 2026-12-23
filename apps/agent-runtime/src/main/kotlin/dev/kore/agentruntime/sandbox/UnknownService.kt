package dev.kore.agentruntime.sandbox

class UnknownService(val service: String, known: Set<String>) : RuntimeException(
    "blocked: unknown service $service; ask for one of: ${known.joinToString()}",
)
