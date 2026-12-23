package dev.kore.agentruntime.admission

private const val MAX_SANDBOXES = 8
private const val MAX_LARGE_SANDBOXES = 4
private const val LARGE_MEMORY_MIB = 5320
private const val NODE_CPU_MILLIS = 16000
private const val NODE_MEMORY_MIB = 21280

class LocalAdmission : AdmissionPort {
    private val held = mutableMapOf<String, AdmissionRequest>()
    private val started = mutableSetOf<String>()

    @Synchronized
    override fun admit(request: AdmissionRequest): Admission {
        val id = request.sandboxId
        if (request.cpuMillis < 1 || request.memoryMiB < 1) {
            return Admission.Refused(BAD_REQUEST, "Sandbox `$id`: set cpuMillis and memoryMiB to 1 or more.")
        }
        if (request.cpuMillis > NODE_CPU_MILLIS || request.memoryMiB > NODE_MEMORY_MIB) {
            return Admission.Refused(
                SHAPE_TOO_LARGE,
                "Sandbox `$id` does not fit a node of $NODE_CPU_MILLIS millicpu and $NODE_MEMORY_MIB MiB. " +
                    "Ask for a smaller shape.",
            )
        }
        if (held.getOrPut(id) { request } != request) {
            return Admission.Refused(
                SHAPE_CONFLICT,
                "Sandbox `$id` is held with another shape. Release `$id`, then call admit again.",
            )
        }
        if (id !in started) {
            fullLimit(request)?.let { return Admission.Wait(it) }
            started.add(id)
        }
        return Admission.Start
    }

    @Synchronized
    override fun release(sandboxId: String) {
        held.remove(sandboxId)
        started.remove(sandboxId)
    }

    private fun fullLimit(request: AdmissionRequest): String? {
        val running = started.map(held::getValue)
        return when {
            running.size >= MAX_SANDBOXES ->
                "$MAX_SANDBOXES sandboxes run, which is the limit. Send the start again after a sandbox stops."
            isLarge(request) && running.count(::isLarge) >= MAX_LARGE_SANDBOXES ->
                "$MAX_LARGE_SANDBOXES sandboxes of $LARGE_MEMORY_MIB MiB or more run, which is the limit. " +
                    "Send the start again after a sandbox stops."
            running.sumOf { it.memoryMiB } + request.memoryMiB > NODE_MEMORY_MIB ->
                "The $NODE_MEMORY_MIB MiB of the node are in use. Send the start again after a sandbox stops."
            running.sumOf { it.cpuMillis } + request.cpuMillis > NODE_CPU_MILLIS ->
                "The $NODE_CPU_MILLIS millicpu of the node are in use. Send the start again after a sandbox stops."
            else -> null
        }
    }

    private fun isLarge(request: AdmissionRequest): Boolean = request.memoryMiB >= LARGE_MEMORY_MIB
}
