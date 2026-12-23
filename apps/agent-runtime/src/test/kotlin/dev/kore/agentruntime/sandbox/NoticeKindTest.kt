package dev.kore.agentruntime.sandbox

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class NoticeKindTest {
    @Test
    fun `each notice is one of these fixed texts, with only the id of the agent sandbox`() {
        val texts = mapOf(
            NoticeKind.SignedOut to
                "The agent sandbox sbx-1 ends and is signed out. End its session in the account settings.",
            NoticeKind.SignOutFailed to
                "The sign-out of the agent sandbox sbx-1 failed. End its session in the account settings now.",
            NoticeKind.DeletedWithNoArchive to "The agent sandbox sbx-1 is deleted at its last end with no archive.",
            NoticeKind.DeletedWithEarlyArchive to
                "The agent sandbox sbx-1 is deleted at its last end. Only its archive from before that end is confirmed.",
            NoticeKind.UnreadableRecord to "The service cannot read the record of the agent sandbox sbx-1, " +
                "so it does not end it. End its session in the account settings. Then restore sbx-1.json in the " +
                "directory of agent-runtime.substrate.records; the service log names the cause. Only if the file " +
                "does not parse, delete it and its actor with kubectl-ate.",
            NoticeKind.WaitsForOwner(7, 2) to
                "The agent sandbox sbx-1 waits for the owner on ticket 7, wait 2. Open its terminal.",
            NoticeKind.ResultHoldsSecret(7) to
                "The result of ticket 7 from the agent sandbox sbx-1 holds a secret. Nothing was pushed. " +
                "End the sandbox, and end its session in the account settings.",
            NoticeKind.TicketEndedWithSandbox(7) to
                "The work of ticket 7 in the agent sandbox sbx-1 is interrupted. The sandbox ended before the " +
                "service took its result, so unsent work is lost. It is not started again.",
            NoticeKind.TicketLostBySandbox(7) to
                "The work of ticket 7 in the agent sandbox sbx-1 is interrupted. The sandbox holds no work of it " +
                "any more. It is not started again.",
        )

        assertEquals(NoticeKind::class.sealedSubclasses.size, texts.size)
        texts.forEach { (kind, text) -> assertEquals(text, kind.message("sbx-1")) }
    }

    @Test
    fun `the same notice told two times is one notice, and each notice has its own id`() {
        val notices = ServiceHistory()

        repeat(2) { notices.tell("factory", "sbx-1", NoticeKind.SignOutFailed) }
        notices.tell("factory", "sbx-2", NoticeKind.SignOutFailed)

        assertEquals(2, notices.notices("factory").map { it.id }.filter { it.isNotBlank() }.toSet().size)
        assertEquals(2, notices.notices("factory").size)
    }
}
