package dev.kore.agentruntime.sandbox

import dev.kore.agentruntime.admission.AdmissionPort
import dev.kore.agentruntime.admission.AdmissionRequest
import dev.kore.agentruntime.services.CatalogService
import dev.kore.agentruntime.settings.SandboxSize
import dev.kore.agentruntime.shape.ShapeRefusal
import dev.kore.agentruntime.shape.WorkloadShape
import java.time.Instant

data class SandboxSpec(
    val id: String,
    val suborg: String,
    val lane: String,
    val product: String,
    val idea: String,
    val size: SandboxSize,
    val requestKey: String? = null,
    val services: List<String> = emptyList(),
    val workerIdentityId: String? = null,
    val signIn: Boolean = false,
)

enum class SandboxEnd { EXPIRY }

data class SandboxRecord(
    val spec: SandboxSpec,
    val state: SandboxState,
    val holder: String?,
    val startedAt: Instant,
    val lastActiveAt: Instant,
    val endedBy: SandboxEnd? = null,
    val transcriptUrl: String? = null,
    val telemetryUrl: String? = null,
    val earlyArchive: ArchiveResult.Confirmed? = null,
    val unfinished: Boolean = false,
    val runState: RunState = RunState.RUNNING,
    val runVersion: Long = 0,
    val runRequestId: String? = null,
)

data class SandboxRequest(
    val suborg: String,
    val lane: String,
    val product: String,
    val idea: String,
    val holder: String,
    val live: Boolean,
    val requestKey: String? = null,
    val services: List<String> = emptyList(),
    val preset: String? = null,
    val shape: WorkloadShape? = null,
    val signIn: Boolean = false,
)

class SandboxWaiting(val reason: String) : RuntimeException(reason)

open class RequestKeyRefused(message: String) : RuntimeException(message)

class SignInChanged : RequestKeyRefused(
    "blocked: an earlier start with this Idempotency-Key has another value of signIn; send a new Idempotency-Key",
)

class RequestKeyChanged(field: String) : RequestKeyRefused(
    "blocked: an earlier start with this Idempotency-Key has another value of $field; send a new Idempotency-Key",
)

data class StartFields(
    val lane: String,
    val product: String,
    val idea: String,
    val sizeName: String,
    val services: List<String>,
)

internal class WaitingStart(val signIn: Boolean, val fields: StartFields)

internal fun SandboxSpec.startFields() = StartFields(lane, product, idea, size.name, services)

internal fun refuseChangedFields(stored: StartFields, asked: StartFields) {
    if (stored.lane != asked.lane) throw RequestKeyChanged("lane")
    if (stored.product != asked.product) throw RequestKeyChanged("product")
    if (stored.idea != asked.idea) throw RequestKeyChanged("idea")
    if (stored.sizeName != asked.sizeName) throw RequestKeyChanged("size")
    if (stored.services != asked.services) throw RequestKeyChanged("services")
}

class StartEnded : RequestKeyRefused(
    "blocked: the agent sandbox of this Idempotency-Key has ended; start a new one with a new key",
)

class AdmissionRefused(val code: String, message: String) : RuntimeException(message)

class IdentityRefused(val code: String, message: String) : RuntimeException(message)

class ShapeRefused(val refusal: ShapeRefusal) : RuntimeException(refusal.message)

data class SandboxLinks(val telemetry: String, val transcript: String)

data class SandboxView(
    val id: String,
    val suborg: String,
    val lane: String,
    val product: String,
    val idea: String,
    val holder: String?,
    val state: SandboxState,
    val size: SandboxSize,
    val startedAt: Instant,
    val links: SandboxLinks,
    val signIn: Boolean = false,
    val endWarning: String? = null,
    val takesNewTickets: Boolean = true,
    val signInEnd: String? = null,
    val archiveNote: String? = null,
    val runState: RunState = RunState.RUNNING,
    val runVersion: Long = 0,
)

private const val OVERHEAD_MIB = 1224
private const val MIB_PER_GIB = 1024
private const val MILLIS_PER_CPU = 1000
private const val GUEST_VCPU_ABOVE_CPU_LIMIT = 1

internal fun admissionRequestOf(spec: SandboxSpec, services: List<CatalogService>): AdmissionRequest =
    AdmissionRequest(
        sandboxId = spec.id,
        suborg = spec.suborg,
        product = spec.product,
        lane = spec.lane,
        cpuMillis = (spec.size.vcpu - GUEST_VCPU_ABOVE_CPU_LIMIT) * MILLIS_PER_CPU + services.sumOf { it.cpuMillis },
        memoryMiB = spec.size.memoryGiB * MIB_PER_GIB + services.sumOf { it.memoryMiB } + OVERHEAD_MIB,
        services = spec.services,
    )

internal fun <T> AdmissionPort?.releasingOnFailure(sandboxId: String, cluster: SandboxCluster, create: () -> T): T =
    try {
        create()
    } catch (failed: RuntimeException) {
        if (this != null && cluster.confirmsNone(sandboxId, failed)) release(sandboxId)
        throw failed
    }

internal fun SandboxCluster.confirmsNone(sandboxId: String, failed: RuntimeException): Boolean =
    failed !is RequestKeyRefused && try {
        find(sandboxId) == null
    } catch (unknown: RuntimeException) {
        failed.addSuppressed(unknown)
        false
    }

class WorkerNotRevoked(
    val id: String,
    cause: RuntimeException? = null,
    remedy: String = "send the stop again when Identity answers",
) : RuntimeException(
    "blocked: the worker identity of $id is not revoked; the agent sandbox stays until it is; $remedy",
    cause,
)
