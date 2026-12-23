package dev.kore.lanes.push

class FakeLaneSubjectPort : LaneSubjectPort {
    private val recorded = mutableListOf<LaneSubject>()

    val pushes: List<LaneSubject>
        get() = synchronized(recorded) { recorded.toList() }

    override fun push(subject: LaneSubject): PushResult {
        synchronized(recorded) { recorded += subject }
        return PushResult.Accepted
    }
}
