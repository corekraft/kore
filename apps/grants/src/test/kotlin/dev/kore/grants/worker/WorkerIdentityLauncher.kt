package dev.kore.grants.worker

import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import org.springframework.http.HttpStatus
import tools.jackson.core.JacksonException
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
private const val ROUTES_FIX = "Call POST /api/v1/worker-identities, GET /api/v1/worker-identities?sandboxId=<sandboxId>, or GET and DELETE /api/v1/worker-identities/<workerIdentityId>."
private const val ISSUE_FIX = "Check the id, or issue a worker identity with POST /api/v1/worker-identities."
internal const val LAUNCHER_CLIENT = "launcher"

class WorkerIdentityLauncher(
    approvals: Map<String, SuborgApprovals>,
    port: Int = 0,
    clock: Clock = Clock.systemUTC(),
) : AutoCloseable {
    private val mapper: ObjectMapper = jacksonObjectMapper()
    private val suborg: String = approvals.keys.singleOrNull()
        ?: throw IllegalArgumentException("The launcher serves one suborg. Start it with the approvals of one suborg, such as acme.")
    private val ownCaller = WorkerCaller(LAUNCHER_CLIENT, suborg)
    private val service = WorkerIdentityService(
        clock = clock,
        approvals = { approvals },
        issuingClients = setOf(LAUNCHER_CLIENT),
        newId = { "wid-${UUID.randomUUID()}" },
        generation = 1L,
        log = ::println,
        sandboxReadingClients = setOf(LAUNCHER_CLIENT),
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
        try {
            when {
                exchange.requestMethod == "POST" && path == ROOT -> issue(exchange)
                exchange.requestMethod == "GET" && path == ROOT && sandboxId != null -> bySandbox(exchange, URLDecoder.decode(sandboxId, StandardCharsets.UTF_8))
                exchange.requestMethod == "GET" && path.startsWith("$ROOT/") -> read(exchange, path.removePrefix("$ROOT/"))
                exchange.requestMethod == "DELETE" && path.startsWith("$ROOT/") -> revoke(exchange, path.removePrefix("$ROOT/"))
                else -> problem(exchange, 404, "No route for ${exchange.requestMethod} $path.", ROUTES_FIX)
            }
        } catch (refused: WorkerIdentityRefused) {
            problem(exchange, refused.code.status, refused.message.orEmpty(), fixFor(refused.code), refused.code.name)
        }
    }

    private fun issue(exchange: HttpExchange) {
        try {
            val request = requestOf(parse(exchange))
            val caller = WorkerCaller(LAUNCHER_CLIENT, request.suborg)
            val outcome = service.issue(caller, request)
            val view = checkNotNull(service.read(caller, outcome.identity.workerIdentityId))
            answer(exchange, if (outcome.created) 201 else 200, mapper.writeValueAsString(viewJson(view)))
        } catch (malformed: BadBody) {
            problem(exchange, 400, malformed.detail, malformed.fix)
        }
    }

    private fun bySandbox(exchange: HttpExchange, sandboxId: String) {
        val view = service.readBySandbox(WorkerReader(LAUNCHER_CLIENT), sandboxId)
        if (view == null) problem(exchange, 404, "No worker identity has sandbox id `$sandboxId`.", ISSUE_FIX)
        else answer(exchange, 200, mapper.writeValueAsString(lookupJson(view)))
    }

    private fun lookupJson(view: WorkerIdentityView): Map<String, Any?> {
        val request = view.identity.request
        return mapOf(
            "workerIdentityId" to view.identity.workerIdentityId,
            "sandboxId" to request.sandboxId,
            "suborg" to request.suborg,
            "state" to view.state.name.lowercase(),
            "expiresAt" to request.expiresAt.toString(),
            "secrets" to request.secrets.sorted(),
        )
    }

    private fun read(exchange: HttpExchange, workerIdentityId: String) {
        val view = service.read(ownCaller, workerIdentityId)
        if (view == null) problem(exchange, 404, "No worker identity has id `$workerIdentityId`.", ISSUE_FIX)
        else answer(exchange, 200, mapper.writeValueAsString(viewJson(view)))
    }

    private fun revoke(exchange: HttpExchange, workerIdentityId: String) {
        service.revoke(ownCaller, workerIdentityId)
        answer(exchange, 204, "")
    }

    private fun parse(exchange: HttpExchange): JsonNode =
        try {
            mapper.readTree(exchange.requestBody.readBytes())
        } catch (malformed: JacksonException) {
            throw BadBody("The body is not JSON.", "Send a WorkerIdentityInput object as JSON.")
        }

    private fun requestOf(node: JsonNode): WorkerIdentityRequest = WorkerIdentityRequest(
        sandboxId = text(node, "sandboxId"),
        suborg = text(node, "suborg"),
        product = text(node, "product"),
        lane = text(node, "lane"),
        idea = text(node, "idea"),
        requestedBy = text(node, "requestedBy"),
        role = node.get("role")?.takeUnless { it.isNull }?.let { if (it.isString) it.asString() else throw BadBody("The field `role` is not a string.", "Send role as a string, or leave it out.") },
        egress = names(node, "egress"),
        secrets = names(node, "secrets"),
        expiresAt = try {
            Instant.parse(text(node, "expiresAt"))
        } catch (malformed: java.time.format.DateTimeParseException) {
            throw BadBody("The field `expiresAt` is not a date-time.", "Send it as an ISO 8601 instant, such as 2026-12-22T12:00:00Z.")
        },
    )

    private fun text(node: JsonNode, field: String): String =
        node.get(field)?.takeIf { it.isString }?.asString()
            ?: throw BadBody("The field `$field` is missing or not a string.", "Send it in the WorkerIdentityInput body.")

    private fun names(node: JsonNode, field: String): Set<String> {
        val items = node.get(field)?.takeIf { it.isArray }
            ?: throw BadBody("The field `$field` is missing or not a list.", "Send it as a list of names.")
        return buildSet {
            items.forEach { item ->
                if (!item.isString) throw BadBody("A name in the field `$field` is not a string.", "Send each name in `$field` as a string, such as api-example.")
                add(item.asString())
            }
        }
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
        ).filterValues { it != null }
    }

    private fun fixFor(code: RefusalCode): String = when (code) {
        RefusalCode.NO_VALID_TOKEN -> "Send the header `Authorization: Bearer <token>`, with a token of the realm platform for the audience `grants`."
        RefusalCode.KEY_SET_UNREACHABLE -> "Send the call again."
        RefusalCode.APPROVALS_OUT_OF_DATE -> "Send the call again."
        RefusalCode.CALLER_NOT_LISTED -> "Send the call from the launcher client, which is the only client that may issue or revoke here."
        RefusalCode.READER_NOT_LISTED -> "Send the lookup from the launcher client, which is the only client that may read by sandbox id here."
        RefusalCode.BODY_NOT_THE_CALLER -> "Send `requestedBy` as `$LAUNCHER_CLIENT`, and the suborg that the launcher started with."
        RefusalCode.INVALID_SANDBOX_ID -> "Send a sandbox id that is not blank and has no control character."
        RefusalCode.INVALID_EXPIRY -> "Send an expiresAt after now and at most 24 hours ahead."
        RefusalCode.SANDBOX_ENDED -> "Start a sandbox with a new sandbox id."
        RefusalCode.SANDBOX_CONFLICT -> "Send the same body as the first request, or use a new sandbox id."
        RefusalCode.GRANT_NOT_APPROVED -> "Send the suborg that the launcher started with and only names in its egress and secrets arguments, or restart the launcher with this suborg and these names."
    }

    private fun problem(exchange: HttpExchange, status: Int, detail: String, fix: String, code: String? = null) {
        val title = HttpStatus.valueOf(status).reasonPhrase
        val type = "/problems/${title.lowercase().replace(' ', '-')}"
        val body = mapOf("type" to type, "title" to title, "status" to status, "detail" to detail, "fix" to fix, "retryable" to false) +
            listOfNotNull(code?.let { "code" to it })
        answer(exchange, status, mapper.writeValueAsString(body), contentType = "application/problem+json")
    }

    private fun answer(exchange: HttpExchange, status: Int, body: String, contentType: String = "application/json") {
        val bytes = body.toByteArray(StandardCharsets.UTF_8)
        exchange.responseHeaders.add("Content-Type", contentType)
        exchange.sendResponseHeaders(status, if (bytes.isEmpty()) -1 else bytes.size.toLong())
        if (bytes.isNotEmpty()) exchange.responseBody.use { it.write(bytes) }
        exchange.close()
    }
}

private class BadBody(val detail: String, val fix: String) : RuntimeException(detail)

internal fun parsePort(text: String): Int = text.toIntOrNull() ?: throw IllegalArgumentException("The port `$text` is not a number. Give the port as a whole number, such as 8080, or leave it out for a free port.")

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
    val port = try { args.getOrNull(3)?.let(::parsePort) ?: 0 } catch (refused: IllegalArgumentException) { System.err.println(refused.message); exitProcess(2) }
    val launcher = WorkerIdentityLauncher(approvals, port = port)
    launcher.start()
    println("worker identity launcher listening on port ${launcher.port}. It has no authentication: run it on a scratch cluster only.")
}
