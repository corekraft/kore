package dev.kore.lanes.stream

import java.io.BufferedReader
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.concurrent.CompletableFuture

internal const val ROUTE_EVENT_COUNT = 2_500
internal const val SMALL_RECEIVE_BUFFER_BYTES = 4_096
private val routeEventBlob = "x".repeat(16_384)

internal fun routeEvent(product: String) =
    NewEvent("slot-free", product, "2026-12-31T09:00:00Z", mapOf("blob" to routeEventBlob))

internal fun connectRawStream(
    port: Int,
    token: String,
    product: String,
    lastEventId: String?,
    receiveBufferBytes: Int? = null,
): Socket {
    val socket = Socket()
    if (receiveBufferBytes != null) socket.receiveBufferSize = receiveBufferBytes
    socket.connect(InetSocketAddress("localhost", port))
    val resume = if (lastEventId == null) "" else "Last-Event-ID: $lastEventId\r\n"
    val request =
        "GET /events/stream?product=$product HTTP/1.1\r\n" +
            "Host: localhost\r\n" +
            "Authorization: Bearer $token\r\n" +
            "Accept: text/event-stream\r\n" +
            resume +
            "\r\n"
    socket.getOutputStream().write(request.toByteArray())
    socket.getOutputStream().flush()
    return socket
}

internal fun readIdsInto(reader: BufferedReader, count: Int, heard: MutableList<Long>) {
    var received = 0
    while (received < count) {
        val line = reader.readLine() ?: return
        if (line.startsWith("id:")) {
            heard.add(line.removePrefix("id:").toLong())
            received += 1
        }
    }
}

internal fun readStreamInto(
    port: Int,
    token: String,
    product: String,
    lastEventId: String?,
    count: Int,
    heard: MutableList<Long>,
): CompletableFuture<Void> {
    val builder =
        HttpRequest.newBuilder(URI.create("http://localhost:$port/events/stream?product=$product"))
            .GET()
            .header("Authorization", "Bearer $token")
    if (lastEventId != null) builder.header("Last-Event-ID", lastEventId)
    val request = builder.build()
    return CompletableFuture.runAsync {
        val response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofInputStream())
        response.body().bufferedReader().use { reader -> readIdsInto(reader, count, heard) }
    }
}

internal fun openStream(port: Int, token: String, product: String): HttpResponse<InputStream> {
    val request =
        HttpRequest.newBuilder(URI.create("http://localhost:$port/events/stream?product=$product"))
            .GET()
            .header("Authorization", "Bearer $token")
            .build()
    return HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofInputStream())
}
