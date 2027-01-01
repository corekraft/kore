package dev.kore.lanes.claims

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class OpenClaimsRestartTest {
    private val flagOn: FlagSource = { true }

    @Test
    fun `open claims count the same after a new store on the same database`() {
        val jdbc = ClaimsDatabase.migratedJdbc()
        val before = ClaimStore(jdbc, flagOn)
        before.open(11, "sbx-1", Role.WORKER, "req-restart-1", "holder", "alpha")
        before.open(12, "sbx-2", Role.WORKER, "req-restart-2", "holder", "alpha")

        val afterRestart = ClaimStore(jdbc, flagOn)

        assertThat(afterRestart.list(ClaimFilter(open = true))).hasSize(2)
        assertThat(afterRestart.list(ClaimFilter(open = true)))
            .isEqualTo(before.list(ClaimFilter(open = true)))
    }
}
