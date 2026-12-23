package dev.kore.agentruntime.sandbox

import org.slf4j.LoggerFactory

fun interface OwnerNotice {
    fun tell(suborg: String, sandboxId: String, message: String)
}

data class Notice(val sandboxId: String, val message: String)

class KeptNotices : OwnerNotice {
    private val log = LoggerFactory.getLogger(KeptNotices::class.java)
    private val kept = mutableListOf<Pair<String, Notice>>()

    @Synchronized
    override fun tell(suborg: String, sandboxId: String, message: String) {
        kept += suborg to Notice(sandboxId, message)
        log.warn("Notice to the owner: {}", message)
    }

    @Synchronized
    fun of(suborg: String): List<Notice> = kept.filter { it.first == suborg }.map { it.second }
}
