package dev.kore.agentruntime.guestscan

class GuestFile(val path: String, val bytes: ByteArray)

interface GuestView {
    fun files(): Sequence<GuestFile>

    fun environment(): Map<String, String>

    fun commandLines(): List<String>
}
