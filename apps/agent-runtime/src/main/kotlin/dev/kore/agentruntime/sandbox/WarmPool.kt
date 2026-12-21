package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock

class WarmPool(
    private val cluster: SandboxCluster,
    private val settings: AgentRuntimeSettings,
    private val clock: Clock,
    private val ids: SandboxIds,
) {
    fun refill(suborg: String): List<SandboxRecord> {
        val quota = settings.quotaOf(suborg)
        val own = cluster.list(suborg).filter { it.spec.suborg == suborg }
        val counted = own.count { it.state != SandboxState.GONE }
        val warm = own.count { it.state == SandboxState.WARM }
        val missing = minOf(settings.warmPool - warm, quota - counted)
        return (0 until maxOf(missing, 0)).map { startWarm(suborg) }
    }

    private fun startWarm(suborg: String): SandboxRecord {
        val spec = SandboxSpec(
            id = ids.next(),
            suborg = suborg,
            lane = UNASSIGNED,
            product = UNASSIGNED,
            idea = UNASSIGNED,
            size = settings.sizes.standard,
        )
        return cluster.create(spec, null, clock.instant())
    }

    private companion object {
        const val UNASSIGNED = "warm"
    }
}
