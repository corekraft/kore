package dev.kore.agentruntime.sandbox

import org.slf4j.LoggerFactory

fun interface OwnerNotice {
    fun tell(suborg: String, sandboxId: String, message: String)
}

data class Notice(val sandboxId: String, val message: String)

class ServiceHistory(private val store: HistoryStore = MemoryHistory()) : OwnerNotice {
    private val log = LoggerFactory.getLogger(ServiceHistory::class.java)
    private var history = store.load()

    @Synchronized
    override fun tell(suborg: String, sandboxId: String, message: String) {
        val told = SuborgNotice(suborg, Notice(sandboxId, message))
        if (told in history.notices) return
        keep(history.copy(notices = history.notices + told))
        log.warn("Notice to the owner: {}", message)
    }

    @Synchronized
    fun notices(suborg: String): List<Notice> = history.notices.filter { it.suborg == suborg }.map { it.notice }

    @Synchronized
    fun ending(end: PendingEnd) = keep(history.copy(pending = history.pending + (end.ended.id to end)))

    @Synchronized
    fun finishEnd(id: String) {
        val end = history.pending[id] ?: return
        val suborg = end.ended.suborg
        end.notice?.let { tell(suborg, id, it) }
        keep(
            history.copy(
                ended = history.ended + end.ended,
                pending = history.pending - id,
                endedKeys = history.endedKeys + listOfNotNull(end.requestKey?.let { "$suborg/$it" }),
            ),
        )
    }

    @Synchronized
    fun pendingEnds(): Set<String> = history.pending.keys.toSet()

    @Synchronized
    fun hasEnded(suborg: String, requestKey: String): Boolean = "$suborg/$requestKey" in history.endedKeys ||
        history.pending.values.any { it.ended.suborg == suborg && it.requestKey == requestKey }

    fun damaged(): String? = store.damaged()

    @Synchronized
    fun sawSignIn(id: String) {
        if (id !in history.sawSignIn) keep(history.copy(sawSignIn = history.sawSignIn + id))
    }

    @Synchronized
    fun hadSignIn(id: String): Boolean = id in history.sawSignIn

    @Synchronized
    fun endedOf(suborg: String): List<EndedSandbox> = history.ended.filter { it.suborg == suborg }

    @Synchronized
    fun archived(id: String, archive: ArchiveResult.Confirmed) =
        keep(history.copy(earlyArchives = history.earlyArchives + (id to archive)))

    @Synchronized
    fun archiveOf(id: String): ArchiveResult.Confirmed? = history.earlyArchives[id]

    private fun keep(changed: History) {
        history = changed
        store.save(changed)
    }
}
