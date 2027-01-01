package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TRANSCRIPT_VOLUME
import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.AlertPort
import dev.kore.agentruntime.sandbox.SandboxSpec
import java.nio.file.Files
import java.nio.file.Path

const val TRANSCRIPT_DISK_FULL: String = "TRANSCRIPT_DISK_FULL"
const val TRANSCRIPT_VOLUME_UNAVAILABLE: String = "TRANSCRIPT_VOLUME_UNAVAILABLE"

class TranscriptRoom(
    private val flags: FlagSource,
    private val directory: Path,
    private val usableBytes: () -> Long,
    private val alerts: AlertPort,
) {
    private var refusal: String? = null

    @Synchronized
    fun requireRoom(spec: SandboxSpec) {
        if (spec.signIn || !flags.isOn(TRANSCRIPT_VOLUME, spec.suborg)) return
        volumeFault()?.let { (problem, access) ->
            if (refusal != TRANSCRIPT_VOLUME_UNAVAILABLE) {
                refusal = TRANSCRIPT_VOLUME_UNAVAILABLE
                alerts.raise(
                    "The transcript volume directory $directory $problem. The start of the " +
                        "agent sandbox ${spec.id} is refused. Mount the transcript volume at $directory$access.",
                )
            }
            throw AdmissionRefused(
                TRANSCRIPT_VOLUME_UNAVAILABLE,
                "blocked: the transcript volume directory $directory $problem, so the " +
                    "start of the agent sandbox ${spec.id} is refused. Ask the owner of agent-runtime to mount the " +
                    "transcript volume at $directory$access, then start the agent sandbox again.",
            )
        }
        val usable = usableBytes()
        if (usable >= TRANSCRIPT_LIMIT_BYTES) {
            refusal = null
            return
        }
        if (refusal != TRANSCRIPT_DISK_FULL) {
            refusal = TRANSCRIPT_DISK_FULL
            alerts.raise(
                "The transcript volume has $usable bytes of room, and one transcript needs $TRANSCRIPT_LIMIT_BYTES " +
                    "bytes. The start of the agent sandbox ${spec.id} is refused. Free room on the transcript volume.",
            )
        }
        throw AdmissionRefused(
            TRANSCRIPT_DISK_FULL,
            "blocked: the transcript volume has no room for the agent sandbox ${spec.id}, so its start is refused. " +
                "The service removes no transcript to make room. Ask the owner of agent-runtime to free room on the " +
                "transcript volume, then start the agent sandbox again.",
        )
    }

    private fun volumeFault(): Pair<String, String>? = when {
        !Files.isDirectory(directory) -> "is missing or is not a directory" to ""
        !Files.isWritable(directory) -> "is not writable" to " with write access for agent-runtime"
        else -> null
    }
}
