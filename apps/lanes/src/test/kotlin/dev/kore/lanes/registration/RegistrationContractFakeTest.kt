package dev.kore.lanes.registration

import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test

class RegistrationContractFakeTest {
    @Test
    fun `passes against a fake registration API that stores what it gets`() {
        withFake(FakeMode.STORES_WHAT_IT_GETS) { keys, api ->
            RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text())
        }
    }

    @Test
    fun `fails and names spendCents against a fake registration API that drops that field`() {
        withFake(FakeMode.DROPS_SPEND_CENTS) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("spendCents")
        }
    }

    @Test
    fun `fails and names the station delivering when the registration API changes its count`() {
        withFake(FakeMode.CHANGES_A_STATION) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("delivering")
        }
    }

    @Test
    fun `fails with the status and the settings to give Undercurrent when the registration API refuses the token`() {
        withFake(FakeMode.STORES_WHAT_IT_GETS) { _, api ->
            RegistrationKeys().use { foreign ->
                assertThatThrownBy { RegistrationContract(api.baseUrl, foreign).verify(RegistrationFixture.text()) }
                    .hasMessageContaining("401")
                    .hasMessageContaining(foreign.issuer)
                    .hasMessageContaining(foreign.keySetAddress)
                    .hasMessageContaining("subject ${RegistrationKeys.SUBJECT} in UNDERCURRENT_REGISTRATION_SUBJECTS")
                    .hasMessageContaining("127.0.0.1, localhost and [::1]")
                    .hasMessageContaining("10 seconds")
            }
        }
    }

    @Test
    fun `names the read address when the read answers with a page that is not JSON`() {
        withFake(FakeMode.READS_AS_HTML) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("is not JSON")
                .hasMessageContaining("${api.baseUrl}/api/registration/subjects/lane/pilot-product")
                .hasMessageContaining(RegistrationTarget.VARIABLE)
        }
    }

    @Test
    fun `names the refused body and the Undercurrent log when the registration API refuses the body`() {
        withFake(FakeMode.REFUSES_THE_BODY) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("422")
                .hasMessageContaining("refused the body")
                .hasMessageContaining("Undercurrent log")
                .hasMessageNotContaining("base address")
        }
    }

    @Test
    fun `names the Undercurrent log for a server error, not the base address`() {
        withFake(FakeMode.FAILS_ON_SERVER) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("500")
                .hasMessageContaining("Undercurrent log")
                .hasMessageNotContaining("base address")
        }
    }

    @Test
    fun `prints no token when an assertion fails`() {
        withFake(FakeMode.DROPS_SPEND_CENTS) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageNotContaining("eyJ")
        }
    }

    private fun withFake(mode: FakeMode, check: (RegistrationKeys, FakeRegistrationApi) -> Unit) {
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(mode, keys).use { api -> check(keys, api) }
        }
    }
}
