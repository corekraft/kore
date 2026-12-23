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
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(FakeMode.STORES_WHAT_IT_GETS, keys).use { api ->
                RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text())
            }
        }
    }

    @Test
    fun `fails and names spendCents against a fake registration API that drops that field`() {
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(FakeMode.DROPS_SPEND_CENTS, keys).use { api ->
                assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                    .hasMessageContaining("spendCents")
            }
        }
    }

    @Test
    fun `fails with the status of the read when the registration API holds no subject for the product`() {
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(FakeMode.LOSES_THE_SUBJECT, keys).use { api ->
                assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                    .hasMessageContaining("404")
                    .hasMessageContaining("/api/registration/subjects/lane/pilot-product")
            }
        }
    }

    @Test
    fun `fails with the status and the settings to give Undercurrent when the registration API refuses the token`() {
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(FakeMode.REJECTS_EVERY_TOKEN, keys).use { api ->
                assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                    .hasMessageContaining("401")
                    .hasMessageContaining(keys.issuer)
                    .hasMessageContaining(keys.keySetAddress)
                    .hasMessageContaining("10 seconds")
            }
        }
    }

    @Test
    fun `names the variable to set in the skip message when no base address is given`() {
        assertThat(RegistrationTarget.baseAddressOf(emptyMap())).isNull()
        assertThat(RegistrationTarget.skipMessage()).contains(RegistrationTarget.VARIABLE)
    }

    @Test
    fun `passes the fixture the contract posts through the lane subject schema check`() {
        assertThat(dev.kore.lanes.push.LaneSubjectSchemaCheck.problems(RegistrationFixture.text())).isEmpty()
    }

    @Test
    fun `prints the advertised host and the fixed port in the settings for the operator`() {
        val port = java.net.ServerSocket(0).use { it.localPort }
        RegistrationKeys(advertisedHost = "lanes-contract.example", port = port).use { keys ->
            assertThat(keys.issuer).isEqualTo("http://lanes-contract.example:$port")
            assertThat(keys.keySetAddress).isEqualTo("http://lanes-contract.example:$port/.well-known/jwks.json")
            assertThat(keys.settingsForOperator()).contains(keys.keySetAddress)
        }
    }

    @Test
    fun `reads the key set host and port from the environment, with loopback and a free port as defaults`() {
        assertThat(RegistrationTarget.keySetHostOf(emptyMap())).isEqualTo("127.0.0.1")
        assertThat(RegistrationTarget.keySetPortOf(emptyMap())).isEqualTo(0)
        assertThat(
            RegistrationTarget.keySetPortOf(mapOf(RegistrationTarget.KEY_SET_PORT_VARIABLE to "8790")),
        ).isEqualTo(8790)
    }

    @Test
    fun `refuses a key set port that is not a number, naming the variable and the value`() {
        assertThatThrownBy { RegistrationTarget.keySetPortOf(mapOf(RegistrationTarget.KEY_SET_PORT_VARIABLE to "eighty")) }
            .hasMessageContaining(RegistrationTarget.KEY_SET_PORT_VARIABLE)
            .hasMessageContaining("eighty")
    }

    @Test
    fun `fails and names the station delivering when the registration API changes its count`() {
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(FakeMode.CHANGES_A_STATION, keys).use { api ->
                assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                    .hasMessageContaining("delivering")
            }
        }
    }

    @Test
    fun `names the Undercurrent variables for the issuer, the key set and the subjects in the settings for the operator`() {
        RegistrationKeys().use { keys ->
            val settings = keys.settingsForOperator()
            assertThat(settings)
                .contains("UNDERCURRENT_REGISTRATION_ISSUER=${keys.issuer}")
                .contains("UNDERCURRENT_REGISTRATION_JWKS=${keys.keySetAddress}")
                .contains("UNDERCURRENT_REGISTRATION_SUBJECTS=lanes")
        }
    }

    @Test
    fun `tells the operator to run with info, which shows the settings the test prints`() {
        assertThat(RegistrationTarget.skipMessage()).contains("--info")
    }

    @Test
    fun `treats a blank base address as no base address`() {
        assertThat(RegistrationTarget.baseAddressOf(mapOf(RegistrationTarget.VARIABLE to "  "))).isNull()
    }

    @Test
    fun `refuses a base address with no scheme, naming the variable, the value and the form to give`() {
        assertThatThrownBy { RegistrationTarget.baseAddressOf(mapOf(RegistrationTarget.VARIABLE to "undercurrent.example")) }
            .hasMessageContaining(RegistrationTarget.VARIABLE)
            .hasMessageContaining("undercurrent.example")
            .hasMessageContaining("https://")
    }

    @Test
    fun `names the key set port and its variable when the port is already in use`() {
        java.net.ServerSocket(0).use { taken ->
            assertThatThrownBy { RegistrationKeys(port = taken.localPort).close() }
                .hasMessageContaining(RegistrationTarget.KEY_SET_PORT_VARIABLE)
                .hasMessageContaining(taken.localPort.toString())
        }
    }

    @Test
    fun `refuses with 401 a token for another audience`() {
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(FakeMode.STORES_WHAT_IT_GETS, keys).use { api ->
                assertThat(postStatus(api.baseUrl, keys.tokenFor("someone-else"))).isEqualTo(401)
            }
        }
    }

    @Test
    fun `refuses with 401 a token for another subject`() {
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(FakeMode.STORES_WHAT_IT_GETS, keys).use { api ->
                assertThat(postStatus(api.baseUrl, keys.tokenFor(RegistrationKeys.AUDIENCE, subject = "someone-else")))
                    .isEqualTo(401)
            }
        }
    }

    @Test
    fun `refuses with 401 a token that another key set issued`() {
        RegistrationKeys().use { trusted ->
            RegistrationKeys().use { other ->
                FakeRegistrationApi(FakeMode.STORES_WHAT_IT_GETS, trusted).use { api ->
                    assertThat(postStatus(api.baseUrl, other.tokenFor(RegistrationKeys.AUDIENCE))).isEqualTo(401)
                }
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
        RegistrationKeys().use { keys ->
            FakeRegistrationApi(FakeMode.READS_AS_HTML, keys).use { api ->
                assertThatThrownBy { RegistrationContract(api.baseUrl, keys).verify(RegistrationFixture.text()) }
                    .hasMessageContaining("is not JSON")
                    .hasMessageContaining("${api.baseUrl}/api/registration/subjects/lane/pilot-product")
                    .hasMessageContaining(RegistrationTarget.VARIABLE)
            }
        }
    }

    private fun postStatus(baseUrl: String, token: String): Int =
        HttpClient.newHttpClient()
            .send(
                HttpRequest.newBuilder(URI.create("$baseUrl/api/registration/subjects"))
                    .header("Authorization", "Bearer $token")
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(RegistrationFixture.text()))
                    .build(),
                HttpResponse.BodyHandlers.ofString(),
            ).statusCode()
}
