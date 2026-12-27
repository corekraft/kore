package dev.kore.grants

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class GrantsProductTest {
    @Test
    fun `names the product grants`() {
        assertEquals("grants", GrantsProduct.NAME)
    }
}
