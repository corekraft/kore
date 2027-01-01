package dev.kore.lanes.weights

import dev.kore.lanes.audit.AuditLog
import dev.kore.lanes.github.GitHubResult
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.BDDMockito.given
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.verifyNoMoreInteractions

class SlotBoardTest {
    private val store = mock(SlotStore::class.java)
    private val claims = mock(OpenClaimCounter::class.java)
    private val audit = mock(AuditLog::class.java)
    private val board = SlotBoard(store, claims, audit)

    @BeforeEach
    fun storeNoSlotsAndNoClaims() {
        given(store.entries()).willReturn(emptyList())
        given(claims.openWorkerClaimCount()).willReturn(GitHubResult.Done(0))
    }

    @Test
    fun `stores the first total at version 0, on one entry with its key, version and caller`() {
        val outcome = board.setSlots("key-1", 4, "owner sets four", 0, "caller")

        assertThat(outcome).isEqualTo(SetSlotsOutcome.Written)
        verify(store).entries()
        verify(store).append(SlotEntry(4, "owner sets four", key = "key-1", version = 0, caller = "caller"))
        verifyNoMoreInteractions(store)
    }

    @Test
    fun `writes one audit entry for a change from 0 to 4 with the caller and the reason`() {
        board.setSlots("key-1", 4, "owner sets four", 0, "caller")

        verify(audit).audit(
            caller = "caller",
            subject = "slots",
            before = "0",
            after = "4",
            reason = "owner sets four",
            key = "key-1",
        )
    }

    @Test
    fun `writes an audit entry with the total before the change, taken from the latest stored change`() {
        given(store.entries()).willReturn(listOf(SlotEntry(4, "first")))

        board.setSlots("key-2", 7, "second", 1, "caller")

        verify(audit).audit(
            caller = "caller",
            subject = "slots",
            before = "4",
            after = "7",
            reason = "second",
            key = "key-2",
        )
    }

    @Test
    fun `answers a repeat of the same key and content as repeated, and writes nothing`() {
        given(store.entries()).willReturn(
            listOf(SlotEntry(4, "owner sets four", key = "key-1", version = 0, caller = "caller")),
        )

        val outcome = board.setSlots("key-1", 4, "owner sets four", 0, "caller")

        assertThat(outcome).isEqualTo(SetSlotsOutcome.Repeated)
        verify(store).entries()
        verify(store, never()).append(anyEntry())
        verifyNoInteractions(audit)
    }

    @Test
    fun `answers a repeat of a stored key after a newer total as repeated, and writes nothing`() {
        given(store.entries()).willReturn(
            listOf(
                SlotEntry(4, "owner sets four", key = "key-1", version = 0, caller = "caller"),
                SlotEntry(7, "owner sets seven", key = "key-2", version = 1, caller = "caller"),
            ),
        )

        val outcome = board.setSlots("key-1", 4, "owner sets four", 0, "caller")

        assertThat(outcome).isEqualTo(SetSlotsOutcome.Repeated)
        verify(store, never()).append(anyEntry())
        verifyNoInteractions(audit)
    }

    @Test
    fun `refuses a stored key with other content as key reused, and writes nothing`() {
        given(store.entries()).willReturn(
            listOf(SlotEntry(4, "owner sets four", key = "key-1", version = 0, caller = "caller")),
        )

        val outcome = board.setSlots("key-1", 7, "owner sets seven", 0, "caller")

        assertThat(outcome).isEqualTo(SetSlotsOutcome.KeyReused)
        verify(store, never()).append(anyEntry())
        verifyNoInteractions(audit)
    }

    @Test
    fun `keeps a key with its caller, so two callers use the same key and a repeat by the same caller is repeated`() {
        val entries = mutableListOf<SlotEntry>()
        val sharedStore = mock(SlotStore::class.java)
        given(sharedStore.entries()).willAnswer { entries.toList() }
        given(sharedStore.append(anyEntry())).willAnswer {
            entries.add(it.getArgument<SlotEntry>(0))
            Unit
        }
        val sharedBoard = SlotBoard(sharedStore, claims, audit)

        val first = sharedBoard.setSlots("shared-key", 4, "first", 0, "caller-a")
        val second = sharedBoard.setSlots("shared-key", 7, "second", 1, "caller-b")
        val repeat = sharedBoard.setSlots("shared-key", 4, "first", 0, "caller-a")

        assertThat(listOf(first, second, repeat)).containsExactly(
            SetSlotsOutcome.Written,
            SetSlotsOutcome.Written,
            SetSlotsOutcome.Repeated,
        )
        assertThat(entries).hasSize(2)
    }

    @Test
    fun `refuses a new key with a version that is not current, reports the current version, and writes nothing`() {
        given(store.entries()).willReturn(listOf(SlotEntry(4, "first"), SlotEntry(7, "second")))

        val outcome = board.setSlots("key-3", 9, "late", 0, "caller")

        assertThat(outcome).isEqualTo(SetSlotsOutcome.StaleVersion(current = 2))
        verify(store, never()).append(anyEntry())
        verifyNoInteractions(audit)
    }

    @Test
    fun `keeps the key of a repeat of the latest total and reason on an entry marked as no change, and no new version`() {
        given(store.entries()).willReturn(listOf(SlotEntry(4, "x")))

        val outcome = board.setSlots("key-4", 4, "x", 1, "caller")

        assertThat(outcome).isEqualTo(SetSlotsOutcome.Unchanged)
        verify(store).append(
            SlotEntry(4, "x", key = "key-4", version = 1, changed = false, caller = "caller"),
        )
        verifyNoInteractions(audit)
    }

    @Test
    fun `counts only the changes toward the version, so a repeat does not move the version`() {
        given(store.entries()).willReturn(
            listOf(
                SlotEntry(4, "x"),
                SlotEntry(4, "x", key = "key-5", version = 1, changed = false, caller = "caller"),
            ),
        )

        val outcome = board.setSlots("key-6", 7, "y", 1, "caller")

        assertThat(outcome).isEqualTo(SetSlotsOutcome.Written)
        verify(store).append(SlotEntry(7, "y", key = "key-6", version = 1, caller = "caller"))
    }

    @Test
    fun `reports the total, the count of open worker claims and the version`() {
        given(store.entries()).willReturn(
            listOf(
                SlotEntry(4, "first"),
                SlotEntry(7, "second"),
                SlotEntry(7, "second", key = "key-2", version = 2, changed = false, caller = "caller"),
            ),
        )
        given(claims.openWorkerClaimCount()).willReturn(GitHubResult.Done(1))

        assertThat(board.getSlots()).isEqualTo(
            GetSlotsOutcome.Done(SlotView(total = 7, usedByWorkers = 1, version = 2)),
        )
    }

    @Test
    fun `reports total zero and version zero before any total is set`() {
        given(claims.openWorkerClaimCount()).willReturn(GitHubResult.Done(0))

        assertThat(board.getSlots()).isEqualTo(
            GetSlotsOutcome.Done(SlotView(total = 0, usedByWorkers = 0, version = 0)),
        )
    }

    @Test
    fun `passes a refusal of the open worker claim count to the caller`() {
        val refused = GitHubResult.Refused("no-durable-store", "This Lanes install has no claim database")
        given(claims.openWorkerClaimCount()).willReturn(refused)

        assertThat(board.getSlots()).isEqualTo(GetSlotsOutcome.Refused(refused))
    }

    private fun anyEntry(): SlotEntry = any(SlotEntry::class.java) ?: SlotEntry(0, "")
}
