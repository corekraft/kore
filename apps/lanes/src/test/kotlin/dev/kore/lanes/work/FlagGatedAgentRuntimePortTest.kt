package dev.kore.lanes.work

import dev.kore.lanes.flags.FlagSource
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class FlagGatedAgentRuntimePortTest {
    private val realPort = FakeAgentRuntimePort()
    private val fakeFlags = object : FlagSource {
        var flagOn = false

        override fun lookup(flag: String): String = if (flagOn) "on" else "off"
    }
    private val port = FlagGatedAgentRuntimePort(fakeFlags) { realPort }

    @Test
    fun `refuses a give with work-off code when the flag is off`() {
        fakeFlags.flagOn = false

        val result = port.give("sandbox-id", 123, "digest-abc")

        assertThat(result).isInstanceOf(GiveResult.Refused::class.java)
        val refused = result as GiveResult.Refused
        assertThat(refused.code).isEqualTo("work-off")
    }

    @Test
    fun `refuses a take with work-off code when the flag is off`() {
        fakeFlags.flagOn = false

        val result = port.take("sandbox-id")

        assertThat(result).isInstanceOf(TakeResult.Refused::class.java)
        val refused = result as TakeResult.Refused
        assertThat(refused.code).isEqualTo("work-off")
    }

    @Test
    fun `delegates to real port when the flag is on`() {
        fakeFlags.flagOn = true
        realPort.holdWork("sandbox-id", 123, "digest-abc", state = "working")

        val result = port.give("sandbox-id", 123, "digest-abc")

        assertThat(result).isInstanceOf(GiveResult.Started::class.java)
    }
}
