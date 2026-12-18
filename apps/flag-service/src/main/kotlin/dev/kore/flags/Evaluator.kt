package dev.kore.flags

import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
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
    @Value("\${flag-service.group-audience-enabled:false}") private val groupAudienceEnabled: Boolean,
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
                return fromLastGood(id, now, targetingKey) ?: Evaluation.Unreadable
            }
        if (read == null) {
            return fromLastGood(id, now, targetingKey) ?: Evaluation.NotFound
        }
        if (read.source != "service") {
            lastGood.remove(id)
            return Evaluation.NotFound
        }
        lastGood[id] = Good(read, now)
        return answer(read, targetingKey, now, "TARGETING_MATCH")
    }

    private fun fromLastGood(id: String, now: Instant, targetingKey: String?): Evaluation? {
        val good = lastGood[id] ?: return null
        if (Duration.between(good.at, now) > KEEP) {
            lastGood.remove(id)
            return null
        }
        return answer(good.snapshot, targetingKey, now, "STALE")
    }

    private fun answer(snapshot: Snapshot, targetingKey: String?, now: Instant, onReason: String): Evaluation {
        val stale = onReason == "STALE"
        val on = snapshot.stage >= 1 && targetingKey != null && audienceEnds(snapshot, targetingKey).any { it.isAfter(now) }
        return when {
            on -> Evaluation.Answer(true, if (stale) "STALE" else "TARGETING_MATCH")
            stale -> Evaluation.Answer(false, "STALE")
            else -> Evaluation.Answer(false, "DEFAULT")
        }
    }

    private fun audienceEnds(snapshot: Snapshot, targetingKey: String): List<Instant> {
        val ref = subjects.ref(targetingKey).joinToString("") { "%02x".format(it) }
        return listOfNotNull(snapshot.audience[ref], if (groupAudienceEnabled) snapshot.groupAudience[ref] else null)
    }

    companion object {
        val KEEP: Duration = Duration.ofMinutes(15)
    }
}
