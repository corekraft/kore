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
    fun ended(sandbox: EndedSandbox) = keep(history.copy(ended = history.ended + sandbox))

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
