package dev.kore.lanes.push

interface LaneSubjectPort {
    fun push(subject: LaneSubject): PushResult
}

sealed interface PushResult {
    data object Accepted : PushResult

    data class Failed(val message: String) : PushResult
}
