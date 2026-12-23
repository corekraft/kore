package dev.kore.agentruntime.sandbox

import org.slf4j.LoggerFactory

data class OwnerNotice(val sandboxId: String, val holder: String?, val message: String)

interface OwnerNotices {
    fun tell(suborg: String, notice: OwnerNotice)

    fun of(suborg: String): List<OwnerNotice>
}

class KeptOwnerNotices : OwnerNotices {
    private val log = LoggerFactory.getLogger(KeptOwnerNotices::class.java)
    private val kept = mutableListOf<Pair<String, OwnerNotice>>()

    @Synchronized
    override fun tell(suborg: String, notice: OwnerNotice) {
        kept += suborg to notice
        log.warn("Notice to the owner: {}", notice.message)
    }

    @Synchronized
    override fun of(suborg: String): List<OwnerNotice> = kept.filter { it.first == suborg }.map { it.second }
}
