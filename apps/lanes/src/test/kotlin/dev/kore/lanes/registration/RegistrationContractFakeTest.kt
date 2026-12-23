package dev.kore.lanes.registration

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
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
    fun `fails with the status of the read when the registration API holds no subject for the product`() {
        withFake(FakeMode.LOSES_THE_SUBJECT) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("404")
                .hasMessageContaining("/api/registration/subjects/lane/pilot-product")
        }
    }

    @Test
    fun `fails with the status and the settings to give Undercurrent when the registration API refuses the token`() {
        withFake(FakeMode.REJECTS_EVERY_TOKEN) { keys, api ->
            assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                .hasMessageContaining("401")
                .hasMessageContaining(keys.issuer)
                .hasMessageContaining(keys.keySetAddress)
                .hasMessageContaining("10 seconds")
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
    fun `refuses with 401 a token for another audience`() {
        withFake(FakeMode.STORES_WHAT_IT_GETS) { keys, api ->
            assertThat(postStatus(api.baseUrl, keys.tokenFor("someone-else"))).isEqualTo(401)
        }
    }

    @Test
    fun `refuses with 401 a token for another subject`() {
        withFake(FakeMode.STORES_WHAT_IT_GETS) { keys, api ->
            assertThat(postStatus(api.baseUrl, keys.tokenFor(RegistrationKeys.AUDIENCE, subject = "someone-else"))).isEqualTo(401)
        }
    }

    @Test
    fun `refuses with 401 a token that another key set issued`() {
        withFake(FakeMode.STORES_WHAT_IT_GETS) { _, api ->
            RegistrationKeys().use { other ->
                assertThat(postStatus(api.baseUrl, other.tokenFor(RegistrationKeys.AUDIENCE))).isEqualTo(401)
            }
        }
    }

    @Test
    fun `refuses with 401 a token when the key set it names is no longer served`() {
        val keys = RegistrationKeys()
        FakeRegistrationApi(FakeMode.STORES_WHAT_IT_GETS, keys).use { api ->
            val token = keys.tokenFor(RegistrationKeys.AUDIENCE)
            keys.close()
            assertThat(postStatus(api.baseUrl, token)).isEqualTo(401)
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

    private fun withFake(mode: FakeMode, check: (RegistrationKeys, FakeRegistrationApi) -> Unit) {
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(mode, keys).use { api -> check(keys, api) }
        }
    }

    private fun postStatus(baseUrl: String, token: String): Int =
        HttpClient.newHttpClient().send(
            HttpRequest.newBuilder(URI.create("$baseUrl/api/registration/subjects"))
                .header("Authorization", "Bearer $token")
                .POST(HttpRequest.BodyPublishers.ofString(RegistrationFixture.text()))
                .build(),
            HttpResponse.BodyHandlers.ofString(),
        ).statusCode()
}
