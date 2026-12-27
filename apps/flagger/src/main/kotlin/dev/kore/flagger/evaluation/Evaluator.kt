package dev.kore.flagger.evaluation

import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

sealed interface Evaluation {
    data class Answer(val value: Boolean, val reason: String) : Evaluation

    data object NotFound : Evaluation

    data object Unreadable : Evaluation
}

@Component
class Evaluator(
    private val reader: FlagReader,
    private val subjects: Subjects,
    private val clock: Clock,
) {
    private data class Good(val snapshot: Snapshot, val at: Instant)

    private val lastGood = ConcurrentHashMap<String, Good>()
    private val log = LoggerFactory.getLogger(Evaluator::class.java)

    fun evaluate(app: String, flag: String, targetingKey: String?): Evaluation {
        val id = "$app/$flag"
        val now = clock.instant()
        val read =
            try {
                reader.snapshot(app, flag)
            } catch (error: Exception) {
                log.warn("The read of flag {} failed with {}", id, error.javaClass.simpleName)
                return fromLastGood(id, flag, now, targetingKey) ?: Evaluation.Unreadable
            }
        if (read == null) {
            return fromLastGood(id, flag, now, targetingKey) ?: Evaluation.NotFound
        }
        if (read.source != "service") {
            lastGood.remove(id)
            return Evaluation.NotFound
        }
        lastGood[id] = Good(read, now)
        return answer(read, flag, targetingKey, now, "TARGETING_MATCH")
    }

    private fun fromLastGood(id: String, flag: String, now: Instant, targetingKey: String?): Evaluation? {
        val good = lastGood[id] ?: return null
        if (Duration.between(good.at, now) > KEEP) {
            lastGood.remove(id)
            return null
        }
        return answer(good.snapshot, flag, targetingKey, now, "STALE")
    }

    private fun answer(snapshot: Snapshot, flag: String, targetingKey: String?, now: Instant, onReason: String): Evaluation {
        val stale = onReason == "STALE"
        val on = if (snapshot.kind == BOOLEAN_KIND) snapshot.stage == BOOLEAN_ON_STAGE else stagedOn(snapshot, flag, targetingKey, now)
        return when {
            on -> Evaluation.Answer(true, if (stale) "STALE" else "TARGETING_MATCH")
            stale -> Evaluation.Answer(false, "STALE")
            else -> Evaluation.Answer(false, "DEFAULT")
        }
    }

    private fun stagedOn(snapshot: Snapshot, flag: String, targetingKey: String?, now: Instant): Boolean =
        snapshot.stage >= ALL_USERS_STAGE ||
            (snapshot.stage >= 1 && targetingKey != null && audienceEnds(snapshot, targetingKey).any { it.isAfter(now) }) ||
            (snapshot.stage >= PERCENTAGE_STAGE && snapshot.percentage != null && !targetingKey.isNullOrBlank() &&
                inPercentage(bucket(flag, targetingKey), snapshot.percentage))

    private fun audienceEnds(snapshot: Snapshot, targetingKey: String): List<Instant> {
        val ref = subjects.ref(targetingKey).joinToString("") { "%02x".format(it) }
        return listOfNotNull(snapshot.audience[ref], snapshot.groupAudience[ref])
    }

    companion object {
        val KEEP: Duration = Duration.ofMinutes(15)
        const val PERCENTAGE_STAGE = 3
        const val ALL_USERS_STAGE = 4
        const val BOOLEAN_KIND = "boolean"
        const val BOOLEAN_ON_STAGE = 1
    }
}
