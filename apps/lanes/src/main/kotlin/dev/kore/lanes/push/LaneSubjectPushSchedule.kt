package dev.kore.lanes.push

import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

@Component
class LaneSubjectPushSchedule(
    private val job: LaneSubjectPushJob,
) {
    @Scheduled(fixedDelay = FIVE_MINUTES_MILLIS)
    fun tick() {
        job.run()
    }

    private companion object {
        const val FIVE_MINUTES_MILLIS = 5L * 60L * 1000L
    }
}
