package dev.kore.lanes.spend

import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import tools.jackson.databind.json.JsonMapper

class FakeSpendSource(private val baseUrl: String, private val token: String) {
    private val client = HttpClient.newHttpClient()

    fun push(entries: List<RecordSpendDraft>): List<HttpResponse<String>> =
        entries.map { entry -> client.send(requestFor(entry), HttpResponse.BodyHandlers.ofString()) }

    private fun requestFor(entry: RecordSpendDraft): HttpRequest {
        val body =
            linkedMapOf<String, Any?>(
                "request" to entry.request,
                "leaf" to entry.leaf,
                "kind" to entry.kind,
                "amountCents" to entry.amountCents,
                "currency" to entry.currency,
                "source" to entry.source,
            )
        if (entry.entryId != null) body["entryId"] = entry.entryId
        return HttpRequest.newBuilder(URI.create("$baseUrl/spend"))
            .header("Content-Type", "application/json")
            .header("Authorization", "Bearer $token")
            .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)))
            .build()
    }

    private companion object {
        val JSON: JsonMapper = JsonMapper.builder().build()
    }
}
