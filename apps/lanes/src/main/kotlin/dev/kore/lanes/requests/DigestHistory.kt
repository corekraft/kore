package dev.kore.lanes.requests

interface DigestHistory {
    fun keys(): List<String>
}

class EmptyDigestHistory : DigestHistory {
    override fun keys(): List<String> = emptyList()
}
