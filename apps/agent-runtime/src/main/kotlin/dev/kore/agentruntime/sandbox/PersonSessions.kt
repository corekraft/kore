package dev.kore.agentruntime.sandbox

fun interface PersonSessions {
    fun isActive(session: String): Boolean
}
