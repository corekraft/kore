package dev.kore.lanes.line

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class DotOfTest {
    private val normalAge = 100

    @Test
    fun `gives a small dot to a request with no spend`() {
        val dot = dotOf(spendCents = null, ageMinutes = 100, normalAgeMinutes = 100, maxSpendCents = 100)

        assertThat(dot.size).isEqualTo(Size.SMALL)
    }

    @Test
    fun `gives a small dot to a spend of zero, which is how a request with no entries reads`() {
        val dot = dotOf(spendCents = 0, ageMinutes = 100, normalAgeMinutes = 100, maxSpendCents = 100)

        assertThat(dot.size).isEqualTo(Size.SMALL)
    }

    @Test
    fun `gives a small dot to any spend when the max spend is zero`() {
        val dot = dotOf(spendCents = 40, ageMinutes = 100, normalAgeMinutes = 100, maxSpendCents = 0)

        assertThat(dot.size).isEqualTo(Size.SMALL)
    }

    @Test
    fun `gives a medium dot to a spend of 40 of a max of 100`() {
        val dot = dotOf(spendCents = 40, ageMinutes = 100, normalAgeMinutes = 100, maxSpendCents = 100)

        assertThat(dot.size).isEqualTo(Size.MEDIUM)
    }

    @Test
    fun `gives a medium dot to a spend of exactly half the max`() {
        val dot = dotOf(spendCents = 50, ageMinutes = 100, normalAgeMinutes = 100, maxSpendCents = 100)

        assertThat(dot.size).isEqualTo(Size.MEDIUM)
    }

    @Test
    fun `gives a large dot to a spend of 60 of a max of 100`() {
        val dot = dotOf(spendCents = 60, ageMinutes = 100, normalAgeMinutes = 100, maxSpendCents = 100)

        assertThat(dot.size).isEqualTo(Size.LARGE)
    }

    @Test
    fun `sizes a request that has no normal age by its spend`() {
        val dot = dotOf(spendCents = 60, ageMinutes = 100, normalAgeMinutes = null, maxSpendCents = 100)

        assertThat(dot.size).isEqualTo(Size.LARGE)
    }

    @Test
    fun `gives the normal band, the sign ok and a plain ring at the normal age`() {
        val dot = dotOf(spendCents = null, ageMinutes = 100, normalAgeMinutes = normalAge, maxSpendCents = 100)

        assertThat(dot.band).isEqualTo(Band.NORMAL)
        assertThat(dot.sign).isEqualTo("ok")
        assertThat(dot.ring).isEqualTo(Ring.PLAIN)
    }

    @Test
    fun `gives the late band and the sign late one minute past the normal age`() {
        val dot = dotOf(spendCents = null, ageMinutes = 101, normalAgeMinutes = normalAge, maxSpendCents = 100)

        assertThat(dot.band).isEqualTo(Band.LATE)
        assertThat(dot.sign).isEqualTo("late")
        assertThat(dot.ring).isEqualTo(Ring.DOUBLE)
    }

    @Test
    fun `keeps the late band at exactly twice the normal age`() {
        val dot = dotOf(spendCents = null, ageMinutes = 200, normalAgeMinutes = normalAge, maxSpendCents = 100)

        assertThat(dot.band).isEqualTo(Band.LATE)
    }

    @Test
    fun `gives the old band, the sign old and a thick ring above twice the normal age`() {
        val dot = dotOf(spendCents = null, ageMinutes = 201, normalAgeMinutes = normalAge, maxSpendCents = 100)

        assertThat(dot.band).isEqualTo(Band.OLD)
        assertThat(dot.sign).isEqualTo("old")
        assertThat(dot.ring).isEqualTo(Ring.THICK)
    }

    @Test
    fun `gives the unknown band, the sign question mark, a dotted ring and grey when the normal age is null`() {
        val dot = dotOf(spendCents = null, ageMinutes = 100, normalAgeMinutes = null, maxSpendCents = 100)

        assertThat(dot.band).isEqualTo(Band.UNKNOWN)
        assertThat(dot.sign).isEqualTo("?")
        assertThat(dot.ring).isEqualTo(Ring.DOTTED)
        assertThat(dot.colour).isEqualTo(Colour.GREY)
    }

    @Test
    fun `gives the unknown band when the age is null`() {
        val dot = dotOf(spendCents = null, ageMinutes = null, normalAgeMinutes = normalAge, maxSpendCents = 100)

        assertThat(dot.band).isEqualTo(Band.UNKNOWN)
    }

    @Test
    fun `gives each band its own colour`() {
        val colours =
            listOf(100, 101, 201, null).map { age ->
                dotOf(spendCents = null, ageMinutes = age, normalAgeMinutes = normalAge, maxSpendCents = 100).colour
            }

        assertThat(colours).containsExactly(Colour.GREEN, Colour.AMBER, Colour.RED, Colour.GREY)
    }

    @Test
    fun `gives each band a different second sign`() {
        val signs =
            listOf(100, 101, 201, null).map { age ->
                dotOf(spendCents = null, ageMinutes = age, normalAgeMinutes = normalAge, maxSpendCents = 100).sign
            }

        assertThat(signs).doesNotHaveDuplicates()
    }
}
