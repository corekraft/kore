package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.admission.Admission
import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import java.time.Clock
import org.slf4j.LoggerFactory

class WarmPool(
    private val cluster: SandboxCluster,
    private val settings: AgentRuntimeSettings,
    private val clock: Clock,
    private val ids: SandboxIds,
    private val admission: AdmissionPort? = null,
    private val startsOn: () -> Boolean = { true },
) {
    private val log = LoggerFactory.getLogger(WarmPool::class.java)

    fun refill(suborg: String): List<SandboxRecord> {
        if (!startsOn()) return emptyList()
        if (!cluster.startsSandboxes) {
            log.warn(
                "The flag {} is on and the flag {} is off, so the warm pool starts no agent sandbox. " +
                    "Turn {} off, or turn {} on when its rollout criteria in flags.yaml are met, and restart " +
                    "the service.",
                SANDBOX_API,
                SUBSTRATE,
                SANDBOX_API,
                SUBSTRATE,
            )
            return emptyList()
        }
        val quota = settings.quotaOf(suborg)
        val own = cluster.list(suborg).filter { it.spec.suborg == suborg }
        val counted = own.count { it.state != SandboxState.GONE }
        val warm = own.count { it.state == SandboxState.WARM }
        val missing = minOf(settings.warmPool - warm, quota - counted)
        return (0 until maxOf(missing, 0)).mapNotNull { startWarm(suborg) }
    }

    private fun startWarm(suborg: String): SandboxRecord? {
        val spec = SandboxSpec(
            id = ids.next(),
            suborg = suborg,
            lane = UNASSIGNED,
            product = UNASSIGNED,
            idea = UNASSIGNED,
            size = settings.sizes.standard,
        )
        if (!admitted(spec)) return null
        return admission.releasingOnFailure(spec.id, cluster) { cluster.create(spec, null, clock.instant()) }
    }

    private fun admitted(spec: SandboxSpec): Boolean {
        val port = admission ?: return true
        val answer = port.admit(admissionRequestOf(spec, emptyList()))
        if (answer is Admission.Wait) port.release(spec.id)
        if (answer is Admission.Refused) log.warn("No warm agent sandbox for {}: {}", spec.suborg, answer.message)
        return answer == Admission.Start
    }

    private companion object {
        const val UNASSIGNED = "warm"
    }
}
