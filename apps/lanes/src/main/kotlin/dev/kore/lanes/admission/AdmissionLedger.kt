package dev.kore.lanes.admission

enum class FullLimit { CPU, MEMORY, SANDBOXES, LARGE_SANDBOXES }

sealed interface Admission {
    data object Start : Admission

    data class Wait(val reason: FullLimit) : Admission
}

class ShapeConflict(message: String) : RuntimeException(message)

class ShapeTooLarge(message: String) : RuntimeException(message)

class AdmissionLedger(
    private val nodeCpuMillis: Int,
    private val nodeMemoryMiB: Int,
    private val maxSandboxes: Int = 8,
    private val maxLargeSandboxes: Int = 4,
    private val largeMemoryMiB: Int = 5320,
) {
    private data class Shape(
        val product: String,
        val cpuMillis: Int,
        val memoryMiB: Int,
        val lane: String,
        val services: List<String>,
    )

    private val running = LinkedHashMap<String, Shape>()
    private val waiting = LinkedHashMap<String, Shape>()

    @Synchronized
    fun admit(
        sandboxId: String,
        product: String,
        cpuMillis: Int,
        memoryMiB: Int,
        lane: String = "",
        services: List<String> = emptyList(),
    ): Admission {
        val shape = Shape(product, cpuMillis, memoryMiB, lane, services.sorted())
        val held = running[sandboxId] ?: waiting[sandboxId]
        if (held == null) {
            refuseIfNeverFits(sandboxId, shape)
            waiting[sandboxId] = shape
            startWaiters()
        } else if (held != shape) {
            throw ShapeConflict(
                "Sandbox `$sandboxId` is held with product `${held.product}`, lane `${held.lane}`, " +
                    "${held.cpuMillis} millicpu, ${held.memoryMiB} MiB and services ${held.services}. " +
                    "Call release(\"$sandboxId\") first, or use another sandbox id.",
            )
        }
        return answerFor(sandboxId)
    }

    @Synchronized
    fun release(sandboxId: String) {
        running.remove(sandboxId)
        waiting.remove(sandboxId)
        startWaiters()
    }

    @Synchronized
    fun get(sandboxId: String): Admission? =
        if (sandboxId in running || sandboxId in waiting) answerFor(sandboxId) else null

    private fun answerFor(sandboxId: String): Admission {
        if (sandboxId in running) return Admission.Start
        return Admission.Wait(checkNotNull(fullLimitFor(waiting.values.first())))
    }

    private fun startWaiters() {
        val oldestFirst = waiting.entries.iterator()
        while (oldestFirst.hasNext()) {
            val (sandboxId, shape) = oldestFirst.next()
            if (fullLimitFor(shape) != null) return
            running[sandboxId] = shape
            oldestFirst.remove()
        }
    }

    private fun fullLimitFor(shape: Shape): FullLimit? =
        when {
            running.values.sumOf { it.cpuMillis.toLong() } + shape.cpuMillis > nodeCpuMillis -> FullLimit.CPU
            running.values.sumOf { it.memoryMiB.toLong() } + shape.memoryMiB > nodeMemoryMiB -> FullLimit.MEMORY
            running.size >= maxSandboxes -> FullLimit.SANDBOXES
            isLarge(shape) && running.values.count(::isLarge) >= maxLargeSandboxes -> FullLimit.LARGE_SANDBOXES
            else -> null
        }

    private fun isLarge(shape: Shape): Boolean = shape.memoryMiB >= largeMemoryMiB

    private fun refuseIfNeverFits(sandboxId: String, shape: Shape) {
        require(shape.cpuMillis > 0 && shape.memoryMiB > 0) {
            "Sandbox `$sandboxId` asks for ${shape.cpuMillis} millicpu and ${shape.memoryMiB} MiB. " +
                "Ask for a cpu and a memory above 0."
        }
        if (maxSandboxes <= 0) refuseTooLarge(sandboxId, "maxSandboxes is $maxSandboxes. Raise maxSandboxes above 0.")
        if (isLarge(shape) && maxLargeSandboxes <= 0) {
            refuseTooLarge(
                sandboxId,
                "maxLargeSandboxes is $maxLargeSandboxes. Raise maxLargeSandboxes above 0, " +
                    "or ask for less than $largeMemoryMiB MiB.",
            )
        }
        if (shape.cpuMillis > nodeCpuMillis || shape.memoryMiB > nodeMemoryMiB) {
            refuseTooLarge(
                sandboxId,
                "It asks for ${shape.cpuMillis} millicpu and ${shape.memoryMiB} MiB on a node of " +
                    "$nodeCpuMillis millicpu and $nodeMemoryMiB MiB. Ask for a smaller shape.",
            )
        }
    }

    private fun refuseTooLarge(sandboxId: String, cause: String): Nothing =
        throw ShapeTooLarge("Sandbox `$sandboxId` can never start. $cause")
}
