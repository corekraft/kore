package dev.kore.lanes.line

import java.time.Instant

interface RequestSource {
    fun read(): RequestRead
}

sealed interface RequestRead {
    data class Done(val requests: List<SourceRequest>, val readAt: Instant) : RequestRead

    data class Refused(val code: String, val message: String) : RequestRead
}
