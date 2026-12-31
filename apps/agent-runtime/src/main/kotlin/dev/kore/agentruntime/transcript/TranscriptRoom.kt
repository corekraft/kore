package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TRANSCRIPT_VOLUME
import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.AlertPort
import dev.kore.agentruntime.sandbox.SandboxSpec

const val TRANSCRIPT_DISK_FULL: String = "TRANSCRIPT_DISK_FULL"

class TranscriptRoom(
    private val flags: FlagSource,
    private val usableBytes: () -> Long,
    private val alerts: AlertPort,
) {
    private var full = false

    @Synchronized
    fun requireRoom(spec: SandboxSpec) {
        if (spec.signIn || !flags.isOn(TRANSCRIPT_VOLUME, spec.suborg)) return
        val usable = usableBytes()
        if (usable >= TRANSCRIPT_LIMIT_BYTES) {
            full = false
            return
        }
        if (!full) {
            full = true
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
}
