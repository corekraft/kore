package dev.kore.agentruntime.credentials

interface SecretsPort {
    fun read(suborg: String, name: String): String?
}
