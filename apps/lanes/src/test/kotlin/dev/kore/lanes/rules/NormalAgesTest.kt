package dev.kore.lanes.rules

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class NormalAgesTest {
    private fun defaultsJson(
        received: String = "1440",
        grilling: String? = "2880",
        specced: String = "1440",
        delivering: String = "10080",
    ): String {
        val ages =
            listOfNotNull(
                "\"received\": $received",
                grilling?.let { "\"grilling\": $it" },
                "\"specced\": $specced",
                "\"delivering\": $delivering",
            )
        return "{\"normalAgeMinutes\": {${ages.joinToString(", ")}}}"
    }

    @Test
    fun `reads the normal age in minutes of each working state`() {
        val ages = NormalAges.parse("defaults.yaml", defaultsJson())

        assertThat(ages.minutesFor("received")).isEqualTo(1440)
        assertThat(ages.minutesFor("grilling")).isEqualTo(2880)
        assertThat(ages.minutesFor("specced")).isEqualTo(1440)
        assertThat(ages.minutesFor("delivering")).isEqualTo(10080)
    }

    @Test
    fun `refuses a defaults file with no normal age for grilling and names the state`() {
        assertThatThrownBy {
            NormalAges.parse("defaults.yaml", defaultsJson(grilling = null))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("grilling")
    }

    @Test
    fun `refuses a normal age that is not a positive whole number and names the state`() {
        assertThatThrownBy {
            NormalAges.parse("defaults.yaml", defaultsJson(specced = "-5"))
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("specced")
    }

    @Test
    fun `refuses a state that is not a working state and names it`() {
        val withLive = defaultsJson().removeSuffix("}}") + ", \"live\": 60}}"

        assertThatThrownBy {
            NormalAges.parse("defaults.yaml", withLive)
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("live")
    }
}
