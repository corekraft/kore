package dev.kore.lanes.claims

import dev.kore.lanes.api.ErrorBody
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class LeafClaimedErrorTest {
    @Test
    fun `names the refusal leaf-already-claimed and says what to do next`() {
        assertThat(leafClaimedError(11)).isEqualTo(
            ErrorBody(
                code = "leaf-already-claimed",
                message = "Leaf 11 already has an open claim, held by another sandbox or by another role.",
                next = "Pick another leaf, or wait until the claim ends.",
            )
        )
    }
}
