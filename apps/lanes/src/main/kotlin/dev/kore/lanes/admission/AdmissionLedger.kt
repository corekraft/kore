package dev.kore.lanes.admission

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.weights.SlotProduct
import dev.kore.lanes.weights.choose
import java.math.BigDecimal
import java.time.Instant

enum class FullLimit { CPU, MEMORY, SANDBOXES, LARGE_SANDBOXES }

sealed interface Admission {
    data object Start : Admission

    data class Wait(val reason: FullLimit) : Admission
}

class ShapeConflict(message: String, val heldAttempt: Int, val highestRefusedAttempt: Int) : RuntimeException(message) {
    val latestAttempt: Int get() = maxOf(heldAttempt, highestRefusedAttempt)
}

class ShapeTooLarge(message: String) : RuntimeException(message)

class StaleAttempt(sandboxId: String, attempt: Int, val latest: Int) : RuntimeException(
    "Lanes already saw attempt $latest of sandbox `$sandboxId`, so it refuses attempt $attempt.",
)

class AdmissionStorageFailure(message: String) : RuntimeException(message)

class AdmissionLedger(
    private val nodeCpuMillis: Int,
    private val nodeMemoryMiB: Int,
    private val maxSandboxes: Int = 8,
    private val maxLargeSandboxes: Int = 4,
    private val largeMemoryMiB: Int = 5320,
    private val weights: () -> Map<String, Long> = { emptyMap() },
    private val store: AdmissionStore? = null,
    private val flags: FlagSource? = null,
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
    private val lastGrants = HashMap<String, Instant>()
    private val latestAttempts = HashMap<String, Int>()
    private val refusedAttempts = HashMap<String, Int>()
    private var grants = 0L
    private var queueCounter = 0
    private var storeLoadFailed = false

    init {
        store?.let { storeInstance ->
            try {
                restoreFromStore(storeInstance)
            } catch (e: Exception) {
                storeLoadFailed = true
            }
        }
    }

    private fun restoreFromStore(storeInstance: AdmissionStore) {
        val runningEntries = storeInstance.listByState("running")
        val waitingEntries = storeInstance.listByState("waiting")
        val releasedEntries = storeInstance.listByState("released")

        runningEntries.forEach { admission ->
            val shape = Shape(admission.product, admission.cpuMillis, admission.memoryMiB, admission.lane, admission.services)
            running[admission.sandboxId] = shape
            latestAttempts[admission.sandboxId] = admission.latestAttempt
            admission.refusedAttempt?.let { refused ->
                refusedAttempts[admission.sandboxId] = refused
            }
            queueCounter = maxOf(queueCounter, admission.queueOrder)
        }

        waitingEntries.forEach { admission ->
            val shape = Shape(admission.product, admission.cpuMillis, admission.memoryMiB, admission.lane, admission.services)
            waiting[admission.sandboxId] = shape
            latestAttempts[admission.sandboxId] = admission.latestAttempt
            admission.refusedAttempt?.let { refused ->
                refusedAttempts[admission.sandboxId] = refused
            }
            queueCounter = maxOf(queueCounter, admission.queueOrder)
        }

        releasedEntries.forEach { admission ->
            latestAttempts[admission.sandboxId] = admission.latestAttempt
            admission.refusedAttempt?.let { refused ->
                refusedAttempts[admission.sandboxId] = refused
            }
        }
    }

    @Synchronized
    fun admit(
        sandboxId: String,
        attempt: Int,
        product: String,
        cpuMillis: Int,
        memoryMiB: Int,
        lane: String = "",
        services: List<String> = emptyList(),
    ): Admission {
        if (storeLoadFailed) throw AdmissionStorageFailure("Cannot load admission history from database")
        val latest = latestAttempts[sandboxId]
        val shape = Shape(product, cpuMillis, memoryMiB, lane, services.sorted())
        val held = running[sandboxId] ?: waiting[sandboxId]
        if (latest != null && (attempt < latest || (attempt == latest && held == null))) {
            throw StaleAttempt(sandboxId, attempt, latest)
        }
        if (held == null) {
            refuseIfNeverFits(sandboxId, shape)
            val newQueueOrder = queueCounter + 1
            persistToStore(sandboxId, attempt, refusedAttempts[sandboxId], shape, "waiting", newQueueOrder)
            waiting[sandboxId] = shape
            queueCounter = newQueueOrder
            latestAttempts[sandboxId] = attempt
        } else if (held != shape) {
            val heldAttempt = checkNotNull(latest)
            val highestRefusedAttempt = maxOf(attempt, refusedAttempts[sandboxId] ?: attempt)
            val heldState = if (sandboxId in running) "running" else "waiting"
            val heldQueueOrder = if (sandboxId in waiting) waiting.keys.indexOf(sandboxId) else 0
            persistToStore(sandboxId, heldAttempt, highestRefusedAttempt, held, heldState, heldQueueOrder)
            refusedAttempts[sandboxId] = highestRefusedAttempt
            val latestAttempt = maxOf(heldAttempt, highestRefusedAttempt)
            throw ShapeConflict(
                "Sandbox `$sandboxId` is held with product `${held.product}`, lane `${held.lane}`, " +
                    "${held.cpuMillis} millicpu, ${held.memoryMiB} MiB and services ${held.services}. " +
                    "Call release(\"$sandboxId\", $heldAttempt) first, then send the call with an attempt above " +
                    "$latestAttempt, or use another sandbox id.",
                heldAttempt,
                highestRefusedAttempt,
            )
        } else {
            latestAttempts[sandboxId] = attempt
        }
        return answerFor(sandboxId, startWaiters())
    }

    @Synchronized
    fun release(sandboxId: String, attempt: Int) {
        val latest = latestAttempts[sandboxId]
        if (latest != null && attempt < latest) return
        val refused = refusedAttempts.remove(sandboxId) ?: attempt
        val newLatest = maxOf(attempt, refused)
        persistReleased(sandboxId, newLatest, refused)
        latestAttempts[sandboxId] = newLatest
        running.remove(sandboxId)
        waiting.remove(sandboxId)
        startWaiters()
    }

    @Synchronized
    fun get(sandboxId: String): Admission? =
        if (sandboxId in running || sandboxId in waiting) answerFor(sandboxId, startWaiters()) else null

    private fun answerFor(sandboxId: String, blocking: FullLimit?): Admission =
        if (sandboxId in running) Admission.Start else Admission.Wait(checkNotNull(blocking))

    private fun startWaiters(): FullLimit? {
        val currentWeights = weights()
        while (waiting.isNotEmpty()) {
            val sandboxId = nextWaiter(currentWeights)
            val shape = waiting.getValue(sandboxId)
            fullLimitFor(shape)?.let { return it }
            persistToStore(sandboxId, latestAttempts[sandboxId]!!, refusedAttempts[sandboxId], shape, "running", 0)
            running[sandboxId] = shape
            waiting.remove(sandboxId)
            lastGrants[shape.product] = Instant.ofEpochMilli(++grants)
        }
        return null
    }

    private fun nextWaiter(currentWeights: Map<String, Long>): String {
        val runningCounts = running.values.groupingBy { it.product }.eachCount()
        val waitingProducts = waiting.values.mapTo(HashSet()) { it.product }
        val chosen = choose(
            (runningCounts.keys + waitingProducts).map { product ->
                SlotProduct(
                    slug = product,
                    weight = BigDecimal.valueOf(currentWeights[product] ?: 0L),
                    hasEligibleLeaf = product in waitingProducts,
                    openWorkerClaims = runningCounts[product] ?: 0,
                    lastGrantAt = lastGrants[product],
                    stopTheLine = false,
                )
            },
        )
        return waiting.entries.first { chosen == null || it.value.product == chosen }.key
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

    private fun persistToStore(
        sandboxId: String,
        attempt: Int,
        refusedAttempt: Int?,
        shape: Shape,
        state: String,
        queueOrder: Int,
    ) {
        if (store == null || flags == null || !isOn("lanes-weights", flags)) return
        try {
            store.upsert(
                sandboxId,
                attempt,
                refusedAttempt,
                shape.product,
                shape.cpuMillis,
                shape.memoryMiB,
                shape.lane,
                shape.services,
                state,
                queueOrder,
            )
        } catch (e: Exception) {
            throw AdmissionStorageFailure("Cannot store admission for sandbox `$sandboxId`: ${e.message}")
        }
    }

    private fun persistReleased(sandboxId: String, latestAttempt: Int, refusedAttempt: Int?) {
        if (store == null || flags == null || !isOn("lanes-weights", flags)) return
        try {
            store.markReleased(sandboxId, latestAttempt, refusedAttempt)
        } catch (e: Exception) {
            throw AdmissionStorageFailure("Cannot mark admission released for sandbox `$sandboxId`: ${e.message}")
        }
    }
}
