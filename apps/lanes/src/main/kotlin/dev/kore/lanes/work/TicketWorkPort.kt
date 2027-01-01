package dev.kore.lanes.work

import dev.kore.lanes.sandboxask.AgentRuntimeCaller
import java.security.MessageDigest

data class LaneTicket(val number: Int, val title: String, val body: String) {
    fun sha256(): String =
        MessageDigest.getInstance("SHA-256").digest("$title\n$body".toByteArray()).joinToString("") { "%02x".format(it) }
}

sealed interface WorkAnswer {
    data class Shown(val ticket: Int, val state: String, val digest: String?) : WorkAnswer

    data class Taken(val ticket: Int, val digest: String, val body: String) : WorkAnswer

    data class Refused(val code: String, val message: String, val next: String = "") : WorkAnswer
}

interface TicketWorkPort {
    fun give(caller: AgentRuntimeCaller, sandbox: String, requestId: String, ticket: Int, sha256: String): WorkAnswer

    fun result(caller: AgentRuntimeCaller, sandbox: String, ticket: Int): WorkAnswer
}
