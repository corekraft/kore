package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.springframework.dao.DuplicateKeyException

class ClaimStoreRepeatAndClashTest {
    private val flagOn: FlagSource = { true }

    @Test
    fun `returns the open claim unchanged when its own sandbox and role open the same leaf again`() {
        val store = ClaimStore(ClaimsDatabase.migratedJdbc(), flagOn)
        val first = (store.open(11, "sbx-1", Role.WORKER, "req-1") as ClaimOutcome.Done).claim

        val again = store.open(11, "sbx-1", Role.WORKER, "req-2")

        assertThat(again).isEqualTo(ClaimOutcome.Done(first))
        assertThat(store.list()).hasSize(1)
    }

    @Test
    fun `passes on a key clash that is not a leaf clash, so its cause is not lost`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val store = ClaimStore(jdbc, flagOn)
        store.open(11, "sbx-1", Role.WORKER, "req-1")
        jdbc.execute("ALTER SEQUENCE claim_key_seq RESTART WITH 1")

        assertThatThrownBy { store.open(12, "sbx-2", Role.WORKER, "req-2") }
            .isInstanceOf(DuplicateKeyException::class.java)
    }
}
