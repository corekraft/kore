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
    private val productsWithRequests: MutableSet<String> = mutableSetOf()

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
        val currentProducts = requestsByProduct.keys

        for ((product, requests) in requestsByProduct) {
            pushForProduct(product, requests, now)
        }

        val productsToRemove = mutableSetOf<String>()
        for (product in productsWithRequests) {
            if (!currentProducts.contains(product)) {
                if (pushZeroCounts(product, now)) {
                    productsToRemove.add(product)
                }
            }
        }
        productsWithRequests.removeAll(productsToRemove)
    }

    private fun pushForProduct(product: String, requests: List<dev.kore.lanes.line.SourceRequest>, now: Instant) {
        val build = buildSubject(product, requests, now)
        when (build) {
            is SubjectBuild.Built -> {
                val subject = build.subject
                for (notice in build.notices) {
                    log.info(notice)
                }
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
                        productsWithRequests.add(product)
                    }
                }
            }
            is SubjectBuild.Refused -> {
                log.info("subject-refused")
            }
        }
    }

    private fun pushZeroCounts(product: String, now: Instant): Boolean {
        val subject = LaneSubject(
            product = product,
            observedAt = now.toString(),
            stations = LaneStations(0, 0, 0, 0, 0),
            requests = emptyList(),
        )
        val bodyWithoutObservedAt = subject.copy(observedAt = "").toJson()
        val lastBody = lastBodies[product]

        if (bodyWithoutObservedAt != lastBody) {
            val result = port.push(subject)
            if (result is PushResult.Accepted) {
                lastBodies[product] = bodyWithoutObservedAt
                lastPushTimes[product] = now
                return true
            }
            return false
        }
        return true
    }
}
