package dev.kore.lanes.admission

import dev.kore.lanes.weights.SlotProduct
import dev.kore.lanes.weights.choose
import java.math.BigDecimal
import java.time.Clock
import java.time.Duration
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

private val RELEASED_ID_LIFETIME: Duration = Duration.ofDays(30)

class AdmissionLedger(
    private val nodeCpuMillis: Int,
    private val nodeMemoryMiB: Int,
    private val maxSandboxes: Int = 8,
    private val maxLargeSandboxes: Int = 4,
    private val largeMemoryMiB: Int = 5320,
    private val weights: () -> Map<String, Long> = { emptyMap() },
    private val store: AdmissionStore = AdmissionStore.InMemory,
    private val clock: Clock = Clock.systemUTC(),
) {
    private val running = LinkedHashMap<String, AdmissionShape>()
    private val waiting = LinkedHashMap<String, AdmissionShape>()
    private val lastGrants = HashMap<String, Instant>()
    private val latestAttempts = HashMap<String, Int>()
    private val refusedAttempts = HashMap<String, Int>()
    private val releasedAt = HashMap<String, Instant>()
    private val arrivals = HashMap<String, Long>()
    private var grants = 0L
    private var arrivalCount = 0L

    init {
        store.load().sortedBy { it.order }.forEach(::restore)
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
        forgetReleased()
        val latest = latestAttempts[sandboxId]
        val shape = AdmissionShape(product, cpuMillis, memoryMiB, lane, services.sorted())
        val held = running[sandboxId] ?: waiting[sandboxId]
        if (latest != null && (attempt < latest || (attempt == latest && held == null))) {
            throw StaleAttempt(sandboxId, attempt, latest)
        }
        if (held == null) {
            refuseIfNeverFits(sandboxId, shape)
            waiting[sandboxId] = shape
            arrivals[sandboxId] = ++arrivalCount
            releasedAt.remove(sandboxId)
        } else if (held != shape) {
            val heldAttempt = checkNotNull(latest)
            val highestRefusedAttempt = maxOf(attempt, refusedAttempts[sandboxId] ?: attempt)
            refusedAttempts[sandboxId] = highestRefusedAttempt
            persist(sandboxId)
            val latestAttempt = maxOf(heldAttempt, highestRefusedAttempt)
            throw ShapeConflict(
                "Sandbox `$sandboxId` is held with product `${held.product}`, lane `${held.lane}`, " +
                    "${held.cpuMillis} millicpu, ${held.memoryMiB} MiB and services ${held.services}. " +
                    "Call release(\"$sandboxId\", $heldAttempt) first, then send the call with an attempt above " +
                    "$latestAttempt, or use another sandbox id.",
                heldAttempt,
                highestRefusedAttempt,
            )
        }
        latestAttempts[sandboxId] = attempt
        persist(sandboxId)
        return answerFor(sandboxId, startWaiters())
    }

    @Synchronized
    fun release(sandboxId: String, attempt: Int) {
        forgetReleased()
        val latest = latestAttempts[sandboxId]
        if (latest != null && attempt < latest) return
        val refused = refusedAttempts.remove(sandboxId) ?: attempt
        val wasHeld = sandboxId in running || sandboxId in waiting
        latestAttempts[sandboxId] = maxOf(attempt, refused)
        running.remove(sandboxId)
        waiting.remove(sandboxId)
        if (wasHeld || latest == null) releasedAt[sandboxId] = clock.instant()
        persist(sandboxId)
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
            persist(sandboxId, AdmissionState.RUNNING, shape)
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

    private fun fullLimitFor(shape: AdmissionShape): FullLimit? =
        when {
            running.values.sumOf { it.cpuMillis.toLong() } + shape.cpuMillis > nodeCpuMillis -> FullLimit.CPU
            running.values.sumOf { it.memoryMiB.toLong() } + shape.memoryMiB > nodeMemoryMiB -> FullLimit.MEMORY
            running.size >= maxSandboxes -> FullLimit.SANDBOXES
            isLarge(shape) && running.values.count(::isLarge) >= maxLargeSandboxes -> FullLimit.LARGE_SANDBOXES
            else -> null
        }

    private fun isLarge(shape: AdmissionShape): Boolean = shape.memoryMiB >= largeMemoryMiB

    private fun refuseIfNeverFits(sandboxId: String, shape: AdmissionShape) {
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

    private fun restore(stored: StoredAdmission) {
        latestAttempts[stored.sandboxId] = stored.attempt
        stored.refusedAttempt?.let { refusedAttempts[stored.sandboxId] = it }
        arrivals[stored.sandboxId] = stored.order
        arrivalCount = maxOf(arrivalCount, stored.order)
        when (stored.state) {
            AdmissionState.RUNNING -> running[stored.sandboxId] = checkNotNull(stored.shape)
            AdmissionState.WAITING -> waiting[stored.sandboxId] = checkNotNull(stored.shape)
            AdmissionState.RELEASED -> releasedAt[stored.sandboxId] = checkNotNull(stored.releasedAt)
        }
    }

    private fun forgetReleased() {
        val cutoff = clock.instant().minus(RELEASED_ID_LIFETIME)
        val expired = releasedAt.filterValues { it.isBefore(cutoff) }.keys.toList()
        expired.forEach { sandboxId ->
            releasedAt.remove(sandboxId)
            latestAttempts.remove(sandboxId)
            refusedAttempts.remove(sandboxId)
            store.forget(sandboxId)
        }
    }

    private fun persist(sandboxId: String) {
        val state = when {
            sandboxId in running -> AdmissionState.RUNNING
            sandboxId in waiting -> AdmissionState.WAITING
            else -> AdmissionState.RELEASED
        }
        persist(sandboxId, state, running[sandboxId] ?: waiting[sandboxId])
    }

    private fun persist(sandboxId: String, state: AdmissionState, shape: AdmissionShape?) {
        val attempt = latestAttempts[sandboxId] ?: return
        store.save(
            StoredAdmission(
                sandboxId = sandboxId,
                attempt = attempt,
                refusedAttempt = refusedAttempts[sandboxId],
                state = state,
                order = arrivals[sandboxId] ?: 0,
                shape = shape,
                releasedAt = releasedAt[sandboxId],
            ),
        )
    }
}
