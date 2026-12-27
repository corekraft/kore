package dev.kore.lanes.push

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import java.time.Instant
import java.time.temporal.ChronoUnit
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

private const val PUSH_INTERVAL_MILLIS = 5L * 60 * 1000
private const val FLAG = "lanes-undercurrent-push"
private const val FORCE_PUSH_INTERVAL_MINUTES = 60L

@Component
class LaneSubjectPushJob(
    private val requestSource: RequestSource,
    private val port: LaneSubjectPort,
    private val flags: FlagSource,
) {
    private val log = LoggerFactory.getLogger("dev.kore.lanes.push")
    private val lastBodies: MutableMap<String, String> = mutableMapOf()
    private val lastPushTimes: MutableMap<String, Instant> = mutableMapOf()

    @Scheduled(fixedRate = PUSH_INTERVAL_MILLIS)
    fun push() {
        if (!isOn(FLAG, flags)) {
            return
        }

        val read = requestSource.read()
        if (read is RequestRead.Refused) {
            return
        }

        if (read !is RequestRead.Done) {
            return
        }

        val now = read.readAt
        val requestsByProduct = read.requests.groupBy { it.product }

        for ((product, requests) in requestsByProduct) {
            val build = buildSubject(product, requests, now)
            when (build) {
                is SubjectBuild.Built -> {
                    val subject = build.subject
                    val bodyWithoutObservedAt = subject.copy(observedAt = "").toJson()
                    val lastBody = lastBodies[product]
                    val lastPushTime = lastPushTimes[product]
                    val shouldForcePush =
                        lastPushTime != null && lastPushTime.until(now, ChronoUnit.MINUTES) >= FORCE_PUSH_INTERVAL_MINUTES

                    if (bodyWithoutObservedAt != lastBody || shouldForcePush) {
                        val result = port.push(subject)
                        if (result is PushResult.Accepted) {
                            lastBodies[product] = bodyWithoutObservedAt
                            lastPushTimes[product] = now
                        }
                    }
                }
                is SubjectBuild.Refused -> {
                    log.info("subject-refused")
                }
            }
        }
    }
}
