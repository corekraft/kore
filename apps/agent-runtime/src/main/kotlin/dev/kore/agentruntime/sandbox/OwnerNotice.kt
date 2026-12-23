package dev.kore.agentruntime.sandbox

import java.util.UUID
import org.slf4j.LoggerFactory

sealed interface NoticeKind {
    fun message(sandboxId: String): String

    data object SignedOut : NoticeKind {
        override fun message(sandboxId: String) =
            "The agent sandbox $sandboxId ends and is signed out. End its session in the account settings."
    }

    data object SignOutFailed : NoticeKind {
        override fun message(sandboxId: String) =
            "The sign-out of the agent sandbox $sandboxId failed. End its session in the account settings now."
    }

    data object DeletedWithNoArchive : NoticeKind {
        override fun message(sandboxId: String) =
            "The agent sandbox $sandboxId is deleted at its last end with no archive."
    }

    data object DeletedWithEarlyArchive : NoticeKind {
        override fun message(sandboxId: String) = "The agent sandbox $sandboxId is deleted at its last end. " +
            "Only its archive from before that end is confirmed."
    }

    data object UnreadableRecord : NoticeKind {
        override fun message(sandboxId: String) =
            "The service cannot read the record of the agent sandbox $sandboxId, so it does not end it. " +
                "End its session in the account settings. Then restore $sandboxId.json in the directory of " +
                "agent-runtime.substrate.records; the service log names the cause. Only if the file does not " +
                "parse, delete it and its actor with kubectl-ate."
    }
}

fun interface OwnerNotice {
    fun tell(suborg: String, sandboxId: String, kind: NoticeKind)
}

data class Notice(val id: String, val sandboxId: String, val message: String)

class KeptNotices : OwnerNotice {
    private val log = LoggerFactory.getLogger(KeptNotices::class.java)
    private val kept = mutableListOf<Pair<String, Notice>>()

    @Synchronized
    override fun tell(suborg: String, sandboxId: String, kind: NoticeKind) {
        val message = kind.message(sandboxId)
        kept += suborg to Notice(UUID.randomUUID().toString(), sandboxId, message)
        log.warn("Notice to the owner: {}", message)
    }

    @Synchronized
    fun of(suborg: String): List<Notice> = kept.filter { it.first == suborg }.map { it.second }
}
