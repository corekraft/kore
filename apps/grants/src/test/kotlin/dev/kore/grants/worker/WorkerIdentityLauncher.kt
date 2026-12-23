package dev.kore.grants.worker

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import tools.jackson.databind.JsonNode
import tools.jackson.databind.ObjectMapper
import tools.jackson.module.kotlin.jacksonObjectMapper
import java.net.InetSocketAddress
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.time.Clock
import java.time.Instant
import java.util.UUID
import kotlin.system.exitProcess

private const val ROOT = "/api/v1/worker-identities"

class WorkerIdentityLauncher(
    approvals: Map<String, SuborgApprovals>,
    port: Int = 0,
    clock: Clock = Clock.systemUTC(),
) : AutoCloseable {
    private val mapper: ObjectMapper = jacksonObjectMapper()
    private val service = WorkerIdentityService(
        clock = clock,
        approvals = approvals,
        newId = { "wid-${UUID.randomUUID()}" },
        log = ::println,
    )
    private val server = HttpServer.create(InetSocketAddress("127.0.0.1", port), 0)

    val port: Int
        get() = server.address.port

    fun start() {
        server.createContext(ROOT, ::route)
        server.start()
    }

    override fun close() {
        server.stop(0)
    }

    private fun route(exchange: HttpExchange) {
        val path = exchange.requestURI.path
        val sandboxId = exchange.requestURI.rawQuery?.let { query ->
            query.split("&").firstOrNull { it.startsWith("sandboxId=") }?.substringAfter("=")
        }
        when {
            exchange.requestMethod == "POST" && path == ROOT -> issue(exchange)
            exchange.requestMethod == "GET" && path == ROOT && sandboxId != null -> bySandbox(exchange, URLDecoder.decode(sandboxId, StandardCharsets.UTF_8))
            exchange.requestMethod == "GET" && path.startsWith("$ROOT/") -> read(exchange, path.removePrefix("$ROOT/"))
            exchange.requestMethod == "DELETE" && path.startsWith("$ROOT/") -> revoke(exchange, path.removePrefix("$ROOT/"))
            else -> answer(exchange, 404, """{"message":"No route for ${exchange.requestMethod} $path. Use the worker identity routes of the Grants OpenAPI file."}""")
        }
    }

    private fun issue(exchange: HttpExchange) {
        try {
            val outcome = service.issue(requestOf(parse(exchange)))
            val view = checkNotNull(service.read(outcome.identity.workerIdentityId))
            answer(exchange, if (outcome.created) 201 else 200, mapper.writeValueAsString(viewJson(view)))
        } catch (refused: WorkerIdentityRefused) {
            answer(exchange, refused.code.status, errorBody(refused))
        } catch (malformed: BadBody) {
            answer(exchange, 400, """{"message":"${malformed.message}"}""")
        }
    }

    private fun bySandbox(exchange: HttpExchange, sandboxId: String) {
        val view = service.readBySandbox(sandboxId)
        if (view == null) answer(exchange, 404, """{"message":"No worker identity has sandbox id `$sandboxId`."}""")
        else answer(exchange, 200, mapper.writeValueAsString(viewJson(view)))
    }

    private fun read(exchange: HttpExchange, workerIdentityId: String) {
        val view = service.read(workerIdentityId)
        if (view == null) answer(exchange, 404, """{"message":"No worker identity has id `$workerIdentityId`."}""")
        else answer(exchange, 200, mapper.writeValueAsString(viewJson(view)))
    }

    private fun revoke(exchange: HttpExchange, workerIdentityId: String) {
        service.revoke(workerIdentityId)
        answer(exchange, 204, "")
    }

    private fun parse(exchange: HttpExchange): JsonNode =
        try {
            mapper.readTree(exchange.requestBody.readBytes())
        } catch (malformed: Exception) {
            throw BadBody("The body is not JSON. Send a WorkerIdentityInput object.")
        }

    private fun requestOf(node: JsonNode): WorkerIdentityRequest = WorkerIdentityRequest(
        sandboxId = text(node, "sandboxId"),
        suborg = text(node, "suborg"),
        product = text(node, "product"),
        lane = text(node, "lane"),
        idea = text(node, "idea"),
        requestedBy = text(node, "requestedBy"),
        role = node.get("role")?.asString(),
        egress = names(node, "egress"),
        secrets = names(node, "secrets"),
        expiresAt = try {
            Instant.parse(text(node, "expiresAt"))
        } catch (malformed: java.time.format.DateTimeParseException) {
            throw BadBody("The field `expiresAt` is not a date-time. Send it as an ISO 8601 instant, such as 2026-12-22T12:00:00Z.")
        },
    )

    private fun text(node: JsonNode, field: String): String =
        node.get(field)?.takeIf { it.isString }?.asString()
            ?: throw BadBody("The field `$field` is missing or not a string. Send it in the WorkerIdentityInput body.")

    private fun names(node: JsonNode, field: String): Set<String> {
        val items = node.get(field)?.takeIf { it.isArray }
            ?: throw BadBody("The field `$field` is missing or not a list. Send it as a list of names.")
        return buildSet { items.forEach { add(it.asString()) } }
    }

    private fun viewJson(view: WorkerIdentityView): Map<String, Any?> {
        val request = view.identity.request
        return mapOf(
            "workerIdentityId" to view.identity.workerIdentityId,
            "sandboxId" to request.sandboxId,
            "suborg" to request.suborg,
            "product" to request.product,
            "lane" to request.lane,
            "idea" to request.idea,
            "requestedBy" to request.requestedBy,
            "role" to request.role,
            "egress" to request.egress.sorted(),
            "secrets" to request.secrets.sorted(),
            "expiresAt" to request.expiresAt.toString(),
            "state" to view.state.name.lowercase(),
        )
    }

    private fun errorBody(refused: WorkerIdentityRefused): String =
        mapper.writeValueAsString(mapOf("code" to refused.code.name, "message" to refused.message))

    private fun answer(exchange: HttpExchange, status: Int, body: String) {
        val bytes = body.toByteArray(StandardCharsets.UTF_8)
        exchange.responseHeaders.add("Content-Type", "application/json")
        exchange.sendResponseHeaders(status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
        if (bytes.isNotEmpty()) exchange.responseBody.use { it.write(bytes) }
        exchange.close()
    }
}

private class BadBody(message: String) : RuntimeException(message)

fun main(args: Array<String>) {
    if (args.size !in 3..4) {
        System.err.println(
            "Usage: WorkerIdentityLauncher <suborg> <egress names, comma separated> <secret names, comma separated> [port]. " +
                "Example: acme api-example,cdn-example github-token 8080",
        )
        exitProcess(2)
    }
    val (suborg, egress, secrets) = args
    val approvals = mapOf(suborg to SuborgApprovals(egress = egress.split(",").toSet(), secrets = secrets.split(",").toSet()))
    val launcher = WorkerIdentityLauncher(approvals, port = args.getOrNull(3)?.toInt() ?: 0)
    launcher.start()
    println("worker identity launcher listening on port ${launcher.port}. It has no authentication: run it on a scratch cluster only.")
}
