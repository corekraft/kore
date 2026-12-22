package dev.kore.agentruntime.admission

private const val MAX_SANDBOXES = 8
private const val MAX_LARGE_SANDBOXES = 4
private const val LARGE_MEMORY_MIB = 5320

class LocalAdmission : AdmissionPort {
    private val held = mutableMapOf<String, AdmissionRequest>()
    private val started = mutableSetOf<String>()

    @Synchronized
    override fun admit(request: AdmissionRequest): Admission {
        val id = request.sandboxId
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
        val largeStarted = started.count { isLarge(held.getValue(it)) }
        return when {
            started.size >= MAX_SANDBOXES ->
                "$MAX_SANDBOXES sandboxes run, which is the limit. Call admit again after a release."
            isLarge(request) && largeStarted >= MAX_LARGE_SANDBOXES ->
                "$MAX_LARGE_SANDBOXES sandboxes of $LARGE_MEMORY_MIB MiB or more run, which is the limit. " +
                    "Call admit again after a release."
            else -> null
        }
    }

    private fun isLarge(request: AdmissionRequest): Boolean = request.memoryMiB >= LARGE_MEMORY_MIB
}
