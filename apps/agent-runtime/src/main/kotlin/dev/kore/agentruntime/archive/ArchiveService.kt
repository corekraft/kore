package dev.kore.agentruntime.archive

import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxRecord

private val UUID_FORM = Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
private val SUBORG_FORM = Regex("[A-Za-z0-9]([-A-Za-z0-9_.]{0,61}[A-Za-z0-9])?")

private class StepFailed(val reason: String) : RuntimeException(reason)

class ArchiveService(
    private val objects: ObjectStore,
    private val transcripts: TranscriptSource,
    private val telemetry: TelemetryCheck,
    private val telemetryBase: String,
) : ArchivePort {
    override fun archive(record: SandboxRecord): ArchiveResult = try {
        confirm(record)
    } catch (refused: StepFailed) {
        ArchiveResult.Failed(refused.reason)
    }

    private fun confirm(record: SandboxRecord): ArchiveResult.Confirmed {
        val id = record.spec.id
        val suborg = record.spec.suborg
        if (!UUID_FORM.matches(id)) {
            throw StepFailed(
                "the id check refused the agent sandbox id; it must be a UUID of lower-case hex digits and " +
                    "hyphens. Pass the id that the service gave the agent sandbox.",
            )
        }
        if (!SUBORG_FORM.matches(suborg)) {
            throw StepFailed(
                "the suborg check refused the suborg; it must be a label value of letters, digits, hyphens, " +
                    "underscores and dots. Pass the suborg of the agent sandbox.",
            )
        }
        val bytes = step("the transcript could not be read; check the transcript source, then run stop again.") {
            transcripts.read(record)
        }
        if (bytes.isEmpty()) {
            throw StepFailed(
                "the transcript is empty, so nothing was archived; check the transcript source, then run stop again.",
            )
        }
        val key = "$suborg/$id/transcript.jsonl"
        step("the transcript could not be written; check the object store, then run stop again.") {
            objects.put(key, bytes)
        }
        val size = step("the transcript size could not be read back; check the object store, then run stop again.") {
            objects.head(key)
        }
        if (size != bytes.size.toLong()) {
            throw StepFailed(
                "the transcript read back a different size than it wrote; check the object store, then run stop again.",
            )
        }
        val confirmed = step("the telemetry check failed; check the telemetry stack, then run stop again.") {
            telemetry.confirmed(id)
        }
        if (!confirmed) throw StepFailed("telemetry not confirmed")
        return ArchiveResult.Confirmed(key, "${telemetryBase.trimEnd('/')}/$suborg/$id")
    }

    private fun <T> step(reason: String, call: () -> T): T = try {
        call()
    } catch (failure: Exception) {
        throw StepFailed(reason)
    }
}
