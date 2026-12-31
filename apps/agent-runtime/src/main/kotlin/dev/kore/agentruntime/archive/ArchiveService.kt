package dev.kore.agentruntime.archive

import dev.kore.agentruntime.sandbox.ArchivePort
import dev.kore.agentruntime.sandbox.ArchiveResult
import dev.kore.agentruntime.sandbox.SandboxRecord
import java.io.IOException
import java.security.MessageDigest
import java.util.HexFormat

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
                "the id check refused the agent sandbox id, which is not a UUID of lower-case hex digits " +
                    "and hyphens. Pass the id that the service gave the agent sandbox.",
            )
        }
        if (!SUBORG_FORM.matches(suborg)) {
            throw StepFailed(
                "the suborg check refused the suborg, which is not a label value of letters, digits, hyphens, " +
                    "underscores and dots. Pass the suborg of the agent sandbox.",
            )
        }
        val bytes = step(
            "the transcript could not be read",
            "Check that the transcript source can read the transcript, then archive again.",
        ) { transcripts.read(record) }
        val digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
        val key = "$suborg/$id/$digest.jsonl"
        step(
            "the transcript could not be written",
            "Check that the store accepts the transcript, then archive again.",
        ) { objects.put(key, bytes) }
        val size = step(
            "the transcript could not be read back",
            "Check that the store answers the size of the transcript, then archive again.",
        ) { objects.head(key) }
        if (size != bytes.size.toLong()) {
            throw StepFailed(
                "the head returned a different size. " +
                    "Check that the store received the whole transcript, then archive again.",
            )
        }
        val confirmed = step(
            "the telemetry check failed",
            "Check that telemetry answers the check, then archive again.",
        ) { telemetry.confirmed(id) }
        if (!confirmed) {
            throw StepFailed(
                "telemetry not confirmed. " +
                    "Check that telemetry received the agent sandbox id, then archive again.",
            )
        }
        return ArchiveResult.Confirmed(key, "${telemetryBase.trimEnd('/')}/$suborg/$id")
    }

    private fun <T> step(reason: String, fix: String, call: () -> T): T = try {
        call()
    } catch (failure: IOException) {
        throw StepFailed("$reason: ${failure.message}. $fix")
    }
}
