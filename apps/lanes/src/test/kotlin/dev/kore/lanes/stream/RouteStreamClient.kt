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
import java.util.concurrent.TimeUnit
import org.assertj.core.api.Assertions.assertThat

internal const val ROUTE_EVENT_COUNT = 2_500
internal const val SMALL_RECEIVE_BUFFER_BYTES = 4_096
internal const val ROUTE_TEST_LIMIT_SECONDS = 60L
internal const val REQUEST_LIMIT_MILLIS = 10_000L
internal const val SOCKET_READ_LIMIT_MILLIS = 10_000L
internal const val BODY_READ_LIMIT_MILLIS = 5_000L
internal const val MAX_REFUSAL_BODY_LINES = 5
internal const val WAIT_LIMIT_MILLIS = 10_000L
internal const val SLACK_MILLIS = 5_000L
internal const val POLL_MILLIS = 20L
private val routeEventBlob = "x".repeat(16_384)

internal fun routeEvent(product: String) =
    NewEvent("slot-free", product, "2026-12-31T09:00:00Z", mapOf("blob" to routeEventBlob))

internal fun <T> withHttpClient(block: (HttpClient) -> T): T {
    val client = HttpClient.newHttpClient()
    try {
        return block(client)
    } finally {
        client.close()
    }
}

internal fun <T> boundedRead(limitMillis: Long, read: () -> T): T =
    CompletableFuture.supplyAsync { read() }.get(limitMillis, TimeUnit.MILLISECONDS)

internal fun connectRawStream(
    port: Int,
    token: String,
    product: String,
    lastEventId: String?,
    receiveBufferBytes: Int? = null,
): Socket {
    val socket = Socket()
    socket.soTimeout = SOCKET_READ_LIMIT_MILLIS.toInt()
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

internal fun routeRequest(port: Int, token: String, product: String, lastEventId: String? = null): HttpRequest {
    val builder =
        HttpRequest.newBuilder(URI.create("http://localhost:$port/events/stream?product=$product"))
            .GET()
            .header("Authorization", "Bearer $token")
    if (lastEventId != null) builder.header("Last-Event-ID", lastEventId)
    return builder.build()
}

internal fun readStreamInto(
    client: HttpClient,
    port: Int,
    token: String,
    product: String,
    lastEventId: String?,
    count: Int,
    heard: MutableList<Long>,
): CompletableFuture<Void> {
    val request = routeRequest(port, token, product, lastEventId)
    return CompletableFuture.runAsync {
        val response = client.send(request, HttpResponse.BodyHandlers.ofInputStream())
        response.body().bufferedReader().use { reader -> readIdsInto(reader, count, heard) }
    }
}

internal fun openStream(client: HttpClient, port: Int, token: String, product: String): HttpResponse<InputStream> =
    boundedRead(REQUEST_LIMIT_MILLIS) {
        client.send(routeRequest(port, token, product), HttpResponse.BodyHandlers.ofInputStream())
    }

internal fun readLinesWithin(body: InputStream, maxLines: Int): List<String> =
    boundedRead(BODY_READ_LIMIT_MILLIS) {
        body.bufferedReader().useLines { lines -> lines.take(maxLines).toList() }
    }

internal fun awaitActiveSubscriptions(store: CountingEventStore, expected: Int, limitMillis: Long) {
    val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(limitMillis)
    while (System.nanoTime() < deadline && store.activeSubscriptions() != expected) {
        Thread.sleep(POLL_MILLIS)
    }
    assertThat(store.activeSubscriptions()).isEqualTo(expected)
}

internal fun awaitAdmission(client: HttpClient, port: Int, token: String, product: String, limitMillis: Long): Boolean {
    val deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(limitMillis)
    while (System.nanoTime() < deadline) {
        val response = openStream(client, port, token, product)
        val admitted = response.statusCode() == 200
        response.body().close()
        if (admitted) return true
        Thread.sleep(POLL_MILLIS)
    }
    return false
}
