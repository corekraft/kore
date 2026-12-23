package dev.kore.lanes.push

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn

class FlagGatedLaneSubjectPort(
    private val flags: FlagSource,
    private val selectPort: () -> LaneSubjectPort,
) : LaneSubjectPort {
    private var chosen: LaneSubjectPort? = null

    @Synchronized
    override fun push(subject: LaneSubject): PushResult {
        if (!isOn(FLAG, flags)) {
            return PushResult.Failed("The push makes no call while the flag $FLAG is off. Turn $FLAG on, then push again.")
        }
        return (chosen ?: selectPort().also { chosen = it }).push(subject)
    }

    private companion object {
        const val FLAG = "lanes-undercurrent-push"
    }
}
