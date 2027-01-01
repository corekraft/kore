package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.github.GitHubResult
import org.springframework.dao.DuplicateKeyException

data class SlotView(
    val total: Long,
    val usedByWorkers: Long,
    val version: Long,
)

sealed class SetSlotsOutcome {
    object Written : SetSlotsOutcome()

    object Unchanged : SetSlotsOutcome()

    object Repeated : SetSlotsOutcome()

    object KeyReused : SetSlotsOutcome()

    data class StaleVersion(val current: Long) : SetSlotsOutcome()
}

sealed interface GetSlotsOutcome {
    data class Done(val slots: SlotView) : GetSlotsOutcome

    data class Refused(val result: GitHubResult.Refused) : GetSlotsOutcome
}

class SlotBoard(
    private val store: SlotStore,
    private val claims: OpenClaimCounter,
    private val audit: AuditLog,
    private val transaction: WriteTransaction = WithoutTransaction,
) {
    @Synchronized
    fun setSlots(key: String, total: Long, reason: String, version: Long, caller: String): SetSlotsOutcome =
        try {
            transaction.run { writeSlots(key, total, reason, version, caller) }
        } catch (violation: DuplicateKeyException) {
            if (!violation.namesConstraint(CHANGED_VERSION_CONSTRAINT)) throw violation
            transaction.run { writeSlots(key, total, reason, version, caller) }
        }

    private fun DuplicateKeyException.namesConstraint(constraint: String): Boolean =
        mostSpecificCause.message.orEmpty().contains(constraint)

    private fun writeSlots(key: String, total: Long, reason: String, version: Long, caller: String): SetSlotsOutcome {
        val entries = store.entries()
        val stored = entries.firstOrNull { it.key == key && it.caller == caller }
        if (stored != null) {
            val sameCall = stored.total == total && stored.reason == reason && stored.version == version
            return if (sameCall) SetSlotsOutcome.Repeated else SetSlotsOutcome.KeyReused
        }
        val current = entries.count { it.changed }.toLong()
        if (version != current) return SetSlotsOutcome.StaleVersion(current)
        val last = entries.lastOrNull { it.changed }
        if (last != null && last.total == total && last.reason == reason) {
            store.append(SlotEntry(total, reason, key, version, changed = false, caller = caller))
            return SetSlotsOutcome.Unchanged
        }
        audit.audit(
            caller = caller,
            subject = SLOTS_SUBJECT,
            before = (last?.total ?: 0L).toString(),
            after = total.toString(),
            reason = reason,
            key = key,
        )
        store.append(SlotEntry(total, reason, key, version, caller = caller))
        return SetSlotsOutcome.Written
    }

    @Synchronized
    fun getSlots(): GetSlotsOutcome {
        val entries = store.entries()
        val total = entries.lastOrNull { it.changed }?.total ?: 0L
        val version = entries.count { it.changed }.toLong()
        val used =
            when (val counted = claims.openWorkerClaimCount()) {
                is GitHubResult.Done -> counted.value.toLong()
                is GitHubResult.Refused -> return GetSlotsOutcome.Refused(counted)
            }
        return GetSlotsOutcome.Done(SlotView(total = total, usedByWorkers = used, version = version))
    }

    private companion object {
        const val SLOTS_SUBJECT = "slots"
        const val CHANGED_VERSION_CONSTRAINT = "slot_entries_version_changed"
    }
}
