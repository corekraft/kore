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
    fun `fails with the method, the address, the status and the settings to give Undercurrent when the registration API refuses the token`() {
        withFake(FakeMode.STORES_WHAT_IT_GETS) { _, api ->
            RegistrationKeys().use { foreign ->
                assertThatThrownBy { RegistrationContract(api.baseUrl, foreign).verify(RegistrationFixture.text()) }
                    .hasMessageContaining("401")
                    .hasMessageContaining("POST ${api.baseUrl}/api/registration/subjects")
                    .hasMessageContaining("Read the log of that registration API.")
                    .hasMessageContaining(foreign.issuer)
                    .hasMessageContaining(foreign.keySetAddress)
                    .hasMessageContaining("entry ${foreign.subjectEntry()} in UNDERCURRENT_REGISTRATION_SUBJECTS")
                    .hasMessageContaining("Undercurrent refused the token")
                    .hasMessageNotContaining("accepted the token")
                    .hasMessageContaining("127.0.0.1, localhost and [::1]")
                    .hasMessageContaining("10 seconds")
            }
        }
    }

    @Test
    fun `fails with the 403 message, which names the entry to add, when Undercurrent accepts the token and refuses the product`() {
        withFake(FakeMode.REFUSES_THE_PRODUCT) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("403")
                .hasMessageContaining("Undercurrent accepted the token")
                .hasMessageContaining("UNDERCURRENT_REGISTRATION_SUBJECTS as the entry ${keys.subjectEntry()}")
                .hasMessageNotContaining("Undercurrent refused the token")
        }
    }

    @Test
    fun `names the method, the address, the cause and the base URL variable when the registration API cannot be reached`() {
        val closed = java.net.ServerSocket(0).use { "http://127.0.0.1:${it.localPort}" }
        RegistrationKeys().use { keys ->
            assertThatThrownBy { RegistrationContract(closed, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("Cannot reach POST $closed/api/registration/subjects")
                .hasMessageContaining("Check that the base URL reaches a running registration API.")
                .hasMessageContaining(RegistrationTarget.VARIABLE)
                .hasCauseInstanceOf(java.io.IOException::class.java)
        }
    }

    @Test
    fun `names the method, the address and the base URL variable when the read answers with a page that is not JSON`() {
        withFake(FakeMode.READS_AS_HTML) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("is not JSON")
                .hasMessageContaining("GET ${api.baseUrl}/api/registration/subjects/lane/pilot-product")
                .hasMessageContaining("Check that the base URL reaches a running registration API, not a page.")
                .hasMessageContaining(RegistrationTarget.VARIABLE)
        }
    }

    @Test
    fun `names the method, the address, the status and the base URL variable when the registration API answers 404`() {
        withFake(FakeMode.STORES_WHAT_IT_GETS) { keys, api ->
            assertThatThrownBy { RegistrationContract("${api.baseUrl}/nope", keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("404")
                .hasMessageContaining("POST ${api.baseUrl}/nope/api/registration/subjects")
                .hasMessageContaining("Read the log of that registration API.")
                .hasMessageContaining(RegistrationTarget.VARIABLE)
        }
    }

    @Test
    fun `names the method, the address and the status when the registration API refuses the body`() {
        withFake(FakeMode.REFUSES_THE_BODY) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("422")
                .hasMessageContaining("POST ${api.baseUrl}/api/registration/subjects")
                .hasMessageContaining("Read the log of that registration API.")
                .hasMessageNotContaining("Undercurrent log")
        }
    }

    @Test
    fun `names the method, the address and the status of a server error`() {
        withFake(FakeMode.FAILS_ON_SERVER) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("500")
                .hasMessageContaining("POST ${api.baseUrl}/api/registration/subjects")
                .hasMessageContaining("Read the log of that registration API.")
                .hasMessageNotContaining("Undercurrent log")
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
