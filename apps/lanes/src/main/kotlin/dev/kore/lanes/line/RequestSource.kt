package dev.kore.lanes.line

interface RequestSource {
    fun read(): RequestRead
}

sealed interface RequestRead {
    data class Done(val requests: List<SourceRequest>) : RequestRead

    data class Refused(val code: String, val message: String) : RequestRead
}
