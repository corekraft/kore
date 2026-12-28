package dev.kore.agentruntime.work

internal object CodeWay {
    private const val IMAGE = "apps/agent-runtime/image/"
    private val files = mapOf(9304 to setOf("${IMAGE}relay.py", "${IMAGE}test_relay.py"))

    fun holds(ticket: Int): Boolean = ticket in files

    fun changes(
        ticket: Int,
        path: String,
    ): Boolean = files[ticket]?.contains(path) == true

    fun sourceHolds(
        ticket: Int,
        path: String,
    ): Boolean = ticket in files && path.startsWith(IMAGE) && '/' !in path.removePrefix(IMAGE)
}
