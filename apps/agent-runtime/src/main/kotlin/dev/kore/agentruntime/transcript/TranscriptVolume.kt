package dev.kore.agentruntime.transcript

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TRANSCRIPT_VOLUME
import dev.kore.agentruntime.sandbox.AlertPort
import java.nio.file.Path

class TranscriptVolume(
    private val flags: FlagSource,
    private val directory: Path,
    private val transcriptBase: String,
    private val createStore: () -> TranscriptFileStore = { TranscriptFileStore(directory, transcriptBase) },
) {
    private val store: TranscriptFileStore by lazy(createStore)

    fun room(alerts: AlertPort): TranscriptRoom = TranscriptRoom(flags, directory, { store.usableBytes() }, alerts)

    fun storeFor(suborg: String): TranscriptFileStore? =
        if (flags.isOn(TRANSCRIPT_VOLUME, suborg)) store else null
}
