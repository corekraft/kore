package dev.kore.lanes.registration

import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import org.assertj.core.api.Assertions.assertThat
import tools.jackson.core.JacksonException
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper

class RegistrationContract(private val baseUrl: String, private val keys: RegistrationKeys) {
    private val mapper = JsonMapper.builder().build()
    private val client = HttpClient.newHttpClient()

    fun verify(body: String) {
        val sent = mapper.readTree(body)
        val product = sent.path("product").asString()
        val token = keys.tokenFor(RegistrationKeys.AUDIENCE)

        assertSuccess(send("POST", "$baseUrl/api/registration/subjects", token, body))
        val read = send("GET", "$baseUrl/api/registration/subjects/lane/$product", token, null)
        assertSuccess(read)

        val readBody = parseAnswer(read)
        assertStationsUnchanged(sent, readBody)
        assertRequestsUnchanged(sent, readBody)
    }

    private fun parseAnswer(response: HttpResponse<String>): JsonNode =
        try {
            mapper.readTree(response.body())
        } catch (failure: JacksonException) {
            throw AssertionError(
                "The answer of ${response.request().method()} ${response.uri()} is not JSON. " +
                    "Check that the base URL reaches a running registration API, not a page. " +
                    "The base URL comes from ${RegistrationTarget.VARIABLE}.",
                failure,
            )
        }

    private fun assertSuccess(response: HttpResponse<String>) {
        val request = "${response.request().method()} ${response.uri()}"
        val status = response.statusCode()
        val message = listOfNotNull("the status of $request. Read the log of that registration API.", settingsAdvice(status))
        assertThat(status)
            .describedAs(message.joinToString(" "))
            .isBetween(200, 299)
    }

    private fun settingsAdvice(status: Int): String? =
        when (status) {
            403 ->
                "Undercurrent accepted the token, but the subject of the token may not write the product " +
                    "of the report. Add the product to UNDERCURRENT_REGISTRATION_SUBJECTS as the entry " +
                    "${keys.subjectEntry()}, then run the test again."
            401 ->
                "Undercurrent refused the token. Give Undercurrent this issuer, key set address, audience and subject, " +
                    "as the run printed them: issuer ${keys.issuer}, key set address ${keys.keySetAddress}, " +
                    "audience ${RegistrationKeys.AUDIENCE}, and the entry ${keys.subjectEntry()} " +
                    "in UNDERCURRENT_REGISTRATION_SUBJECTS. " +
                    "Undercurrent accepts an http key set address only for 127.0.0.1, localhost and [::1], so keep " +
                    "${RegistrationTarget.KEY_SET_HOST_VARIABLE} at one of those three. When Undercurrent runs on another " +
                    "machine, make the key set port answer on that machine's 127.0.0.1 through a tunnel. " +
                    "Undercurrent must read the new key of this run, which changes on every run. " +
                    "Set ${RegistrationTarget.KEY_SET_HOST_VARIABLE} and ${RegistrationTarget.KEY_SET_PORT_VARIABLE} " +
                    "to keep the address the same between runs. Undercurrent does not fetch the key set again " +
                    "for 10 seconds after a fetch, so wait 10 seconds, then run the test again."
            404 -> "The base URL comes from ${RegistrationTarget.VARIABLE}."
            else -> null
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
                "Cannot reach $method $url: ${failure.message}. " +
                    "Check that the base URL reaches a running registration API. " +
                    "The base URL comes from ${RegistrationTarget.VARIABLE}.",
                failure,
            )
        }
    }

    private companion object {
        val STATIONS = listOf("received", "grilling", "specced", "delivering", "live")
    }
}
