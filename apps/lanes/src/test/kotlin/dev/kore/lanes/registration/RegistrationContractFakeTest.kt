package dev.kore.lanes.registration

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class RegistrationContractFakeTest {
    @Test
    fun `passes against a fake registration API that stores what it gets`() {
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(FakeMode.STORES_WHAT_IT_GETS).use { api ->
                RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text())
            }
        }
    }

    @Test
    fun `fails and names spendCents against a fake registration API that drops that field`() {
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(FakeMode.DROPS_SPEND_CENTS).use { api ->
                assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                    .hasMessageContaining("spendCents")
            }
        }
    }

    @Test
    fun `names the variable to set in the skip message when no base address is given`() {
        assertThat(RegistrationTarget.baseAddressOf(emptyMap())).isNull()
        assertThat(RegistrationTarget.skipMessage()).contains(RegistrationTarget.VARIABLE)
    }

    @Test
    fun `treats a blank base address as no base address`() {
        assertThat(RegistrationTarget.baseAddressOf(mapOf(RegistrationTarget.VARIABLE to "  "))).isNull()
    }
}
