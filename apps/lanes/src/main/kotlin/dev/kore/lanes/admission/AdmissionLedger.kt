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
    private data class Shape(val product: String, val cpuMillis: Int, val memoryMiB: Int)

    private val running = LinkedHashMap<String, Shape>()
    private val waiting = LinkedHashMap<String, Shape>()

    @Synchronized
    fun admit(sandboxId: String, product: String, cpuMillis: Int, memoryMiB: Int): Admission {
        val shape = Shape(product, cpuMillis, memoryMiB)
        val held = running[sandboxId] ?: waiting[sandboxId]
        if (held == null) {
            refuseIfNeverFits(sandboxId, shape)
            waiting[sandboxId] = shape
            startWaiters()
        } else if (held != shape) {
            throw ShapeConflict(
                "Sandbox `$sandboxId` is held with product `${held.product}`, ${held.cpuMillis} millicpu " +
                    "and ${held.memoryMiB} MiB. Call release(\"$sandboxId\") first, or use another sandbox id.",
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
        val countAllowsIt = maxSandboxes > 0 && (!isLarge(shape) || maxLargeSandboxes > 0)
        if (shape.cpuMillis <= nodeCpuMillis && shape.memoryMiB <= nodeMemoryMiB && countAllowsIt) return
        throw ShapeTooLarge(
            "Sandbox `$sandboxId` asks for ${shape.cpuMillis} millicpu and ${shape.memoryMiB} MiB, which can never " +
                "start on a node of $nodeCpuMillis millicpu and $nodeMemoryMiB MiB that admits $maxSandboxes " +
                "sandboxes and $maxLargeSandboxes large sandboxes of $largeMemoryMiB MiB or more. " +
                "Ask for a smaller shape.",
        )
    }
}
