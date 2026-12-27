package dev.kore.lanes.push

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FlagGatedLaneSubjectPortTest {
    @Test
    fun `builds nothing and makes no call while the flag lanes-undercurrent-push is off`() {
        var built = 0
        val fake = FakeLaneSubjectPort()
        val gate = FlagGatedLaneSubjectPort(flags = { false }, selectPort = { built += 1; fake })

        val result = gate.push(sampleSubject())

        assertThat(built).isZero()
        assertThat(fake.pushes).isEmpty()
        assertThat((result as PushResult.Failed).message).contains("lanes-undercurrent-push")
    }

    @Test
    fun `builds the port once, on the first push with the flag on, and reuses it`() {
        var built = 0
        val fake = FakeLaneSubjectPort()
        val gate = FlagGatedLaneSubjectPort(flags = { name -> name == "lanes-undercurrent-push" }, selectPort = { built += 1; fake })

        gate.push(sampleSubject())
        gate.push(sampleSubject(spendCents = 90, currency = "USD"))

        assertThat(built).isEqualTo(1)
        assertThat(fake.pushes).hasSize(2)
    }
}
