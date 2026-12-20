package dev.kore.lanes.weights

import java.math.BigDecimal
import java.time.Instant
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class ChooseTest {
    private val early: Instant = Instant.parse("2026-01-01T00:00:00Z")
    private val late: Instant = Instant.parse("2026-06-01T00:00:00Z")

    private fun product(
        slug: String,
        weight: Int = 1,
        hasEligibleLeaf: Boolean = true,
        openWorkerClaims: Int = 0,
        lastGrantAt: Instant? = null,
        stopTheLine: Boolean = false,
    ) = SlotProduct(
        slug = slug,
        weight = BigDecimal(weight),
        hasEligibleLeaf = hasEligibleLeaf,
        openWorkerClaims = openWorkerClaims,
        lastGrantAt = lastGrantAt,
        stopTheLine = stopTheLine,
    )

    @Test
    fun `gives the slot to the heavier product when no claims are open`() {
        val result = choose(listOf(product("alpha", weight = 3), product("beta", weight = 1)))

        assertThat(result).isEqualTo("alpha")
    }

    @Test
    fun `gives the slot to the lighter product when the heavier one holds every open claim`() {
        val result =
            choose(
                listOf(
                    product("alpha", weight = 3, openWorkerClaims = 3),
                    product("beta", weight = 1, openWorkerClaims = 0),
                ),
            )

        assertThat(result).isEqualTo("beta")
    }

    @Test
    fun `leaves out a product of weight zero, so the other product wins`() {
        val result = choose(listOf(product("alpha", weight = 0), product("beta", weight = 1)))

        assertThat(result).isEqualTo("beta")
    }

    @Test
    fun `gives the slot to a stop-the-line product of weight zero`() {
        val result =
            choose(
                listOf(
                    product("alpha", weight = 0, stopTheLine = true),
                    product("beta", weight = 1),
                ),
            )

        assertThat(result).isEqualTo("alpha")
    }

    @Test
    fun `gives a stop-the-line product the slot over a product with a larger gap`() {
        val result =
            choose(
                listOf(
                    product("alpha", weight = 1, openWorkerClaims = 5, stopTheLine = true),
                    product("beta", weight = 3, openWorkerClaims = 0),
                ),
            )

        assertThat(result).isEqualTo("alpha")
    }

    @Test
    fun `gives the slot to the older stop-the-line product, and a product never granted is oldest`() {
        val result =
            choose(
                listOf(
                    product("alpha", stopTheLine = true, lastGrantAt = late),
                    product("beta", stopTheLine = true, lastGrantAt = early),
                    product("gamma", stopTheLine = true, lastGrantAt = null),
                ),
            )

        assertThat(result).isEqualTo("gamma")
    }

    @Test
    fun `breaks a tie between two stop-the-line products by the first slug in alphabetic order`() {
        val result =
            choose(
                listOf(
                    product("beta", stopTheLine = true, lastGrantAt = early),
                    product("alpha", stopTheLine = true, lastGrantAt = early),
                ),
            )

        assertThat(result).isEqualTo("alpha")
    }

    @Test
    fun `returns null when no product has an eligible leaf`() {
        val result =
            choose(
                listOf(
                    product("alpha", hasEligibleLeaf = false),
                    product("beta", hasEligibleLeaf = false),
                ),
            )

        assertThat(result).isNull()
    }

    @Test
    fun `never gives the slot to a product without an eligible leaf, even with the largest gap`() {
        val result =
            choose(
                listOf(
                    product("alpha", weight = 9, hasEligibleLeaf = false),
                    product("beta", weight = 1),
                ),
            )

        assertThat(result).isEqualTo("beta")
    }

    @Test
    fun `breaks an equal gap by the older lastGrantAt`() {
        val result =
            choose(
                listOf(
                    product("alpha", lastGrantAt = late),
                    product("beta", lastGrantAt = early),
                ),
            )

        assertThat(result).isEqualTo("beta")
    }

    @Test
    fun `breaks an equal gap and an equal lastGrantAt by the first slug in alphabetic order`() {
        val result =
            choose(
                listOf(
                    product("beta", lastGrantAt = early),
                    product("alpha", lastGrantAt = early),
                ),
            )

        assertThat(result).isEqualTo("alpha")
    }

    @Test
    fun `counts the open claims of a product that cannot take the slot in every real share`() {
        val result =
            choose(
                listOf(
                    product("alpha", weight = 1, openWorkerClaims = 0),
                    product("beta", weight = 3, openWorkerClaims = 1),
                    product("gamma", weight = 0, hasEligibleLeaf = false, openWorkerClaims = 2),
                ),
            )

        assertThat(result).isEqualTo("beta")
    }

    @Test
    fun `refuses a negative weight and names the product`() {
        assertThatThrownBy { choose(listOf(product("alpha", weight = -1))) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessage("Product `alpha` has weight -1. Set its weight to zero or more.")
    }

    @Test
    fun `refuses a negative open claim count and names the product`() {
        assertThatThrownBy { choose(listOf(product("alpha", openWorkerClaims = -2))) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessage("Product `alpha` has -2 open worker claims. Count its open claims as zero or more.")
    }
}
