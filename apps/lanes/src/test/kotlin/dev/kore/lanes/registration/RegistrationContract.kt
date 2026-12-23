package dev.kore.lanes.registration

import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class RegistrationContract(private val baseUrl: String, private val keys: RegistrationKeys) {
    private val mapper = JsonMapper.builder().build()
    private val client = HttpClient.newHttpClient()

    fun verify(body: String) {
        val sent = mapper.readTree(body)
        val product = sent.path("product").asString()
        val token = keys.tokenFor(RegistrationKeys.AUDIENCE)

        val posted = send("POST", "$baseUrl/api/registration/subjects", token, body)
        assertThat(posted.statusCode())
            .describedAs("the status of the POST of the lane subject. Check the base address in ${RegistrationTarget.VARIABLE} and the settings Undercurrent holds.")
            .isBetween(200, 299)

        val read = mapper.readTree(send("GET", "$baseUrl/api/registration/subjects/lane/$product", token, null).body())
        assertStationsUnchanged(sent, read)
        assertRequestsUnchanged(sent, read)
    }

    private fun assertStationsUnchanged(sent: JsonNode, read: JsonNode) {
        for (station in STATIONS) {
            assertThat(read.path("stations").path(station))
                .describedAs("the count of the station `$station`. The registration API must hand back each count unchanged.")
                .isEqualTo(sent.path("stations").path(station))
        }
    }

    private fun assertRequestsUnchanged(sent: JsonNode, read: JsonNode) {
        val sentRequests = sent.path("requests")
        val readRequests = read.path("requests")
        assertThat(readRequests.size())
            .describedAs("the number of requests. The registration API must hand back every request.")
            .isEqualTo(sentRequests.size())
        sentRequests.forEachIndexed { index, request ->
            val key = request.path("key").asString()
            val got = readRequests.get(index)
            request.properties().forEach { (field, expected) ->
                assertThat(got.get(field))
                    .describedAs("the field `$field` of the request `$key`. The registration API dropped or changed it. Store each request field as it was sent.")
                    .isEqualTo(expected)
            }
        }
    }

    private fun send(method: String, url: String, token: String, body: String?): HttpResponse<String> {
        val builder = HttpRequest.newBuilder(URI.create(url)).header("Authorization", "Bearer $token")
        val request =
            if (body == null) {
                builder.GET().build()
            } else {
                builder.header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build()
            }
        return try {
            client.send(request, HttpResponse.BodyHandlers.ofString())
        } catch (failure: IOException) {
            throw AssertionError(
                "Cannot reach $method $url: ${failure.message}. Check the base address in ${RegistrationTarget.VARIABLE}.",
                failure,
            )
        }
    }

    private companion object {
        val STATIONS = listOf("received", "grilling", "specced", "delivering", "live")
    }
}
