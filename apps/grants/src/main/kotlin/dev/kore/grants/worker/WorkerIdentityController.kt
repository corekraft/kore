package dev.kore.grants.worker

import com.fasterxml.jackson.annotation.JsonInclude
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import tools.jackson.core.JacksonException
import java.net.URI
import java.time.Instant

private const val MAX_NAMES = 20
private const val MAX_TEXT_LENGTH = 128
private val NAME_PATTERN = Regex("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$")
private val TEXT_PATTERN = Regex("^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$")

class InvalidWorkerIdentityBody(val detail: String, val fix: String) : RuntimeException(detail)

data class WorkerIdentityBody(
    val sandboxId: String,
    val suborg: String,
    val product: String,
    val lane: String,
    val idea: String,
    val requestedBy: String,
    val role: String? = null,
    val egress: List<String?>,
    val secrets: List<String?>,
    val expiresAt: Instant,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class WorkerIdentityJson(
    val workerIdentityId: String,
    val state: String,
    val sandboxId: String,
    val suborg: String,
    val product: String,
    val lane: String,
    val idea: String,
    val requestedBy: String,
    val role: String?,
    val egress: Set<String>,
    val secrets: Set<String>,
    val expiresAt: Instant,
) {
    companion object {
        fun of(view: WorkerIdentityView): WorkerIdentityJson {
            val request = view.identity.request
            return WorkerIdentityJson(
                workerIdentityId = view.identity.workerIdentityId,
                state = view.state.name.lowercase(),
                sandboxId = request.sandboxId,
                suborg = request.suborg,
                product = request.product,
                lane = request.lane,
                idea = request.idea,
                requestedBy = request.requestedBy,
                role = request.role,
                egress = request.egress,
                secrets = request.secrets,
                expiresAt = request.expiresAt,
            )
        }
    }
}

@JsonInclude(JsonInclude.Include.NON_NULL)
data class WorkerIdentityLookupJson(
    val workerIdentityId: String,
    val sandboxId: String,
    val suborg: String,
    val state: String,
    val expiresAt: Instant,
    val secrets: List<String>,
) {
    companion object {
        fun of(view: WorkerIdentityView): WorkerIdentityLookupJson {
            val request = view.identity.request
            return WorkerIdentityLookupJson(
                workerIdentityId = view.identity.workerIdentityId,
                sandboxId = request.sandboxId,
                suborg = request.suborg,
                state = view.state.name.lowercase(),
                expiresAt = request.expiresAt,
                secrets = request.secrets.sorted(),
            )
        }
    }
}

@RestController
@ConditionalOnProperty(name = ["grants.worker-identity.enabled"], havingValue = "true")
class WorkerIdentityController(private val service: WorkerIdentityService, private val callers: WorkerCallers) {
    @GetMapping("/api/v1/worker-identities")
    fun readBySandbox(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestParam(name = "sandboxId", required = false) sandboxId: String?,
    ): ResponseEntity<*> {
        val view = service.readBySandbox(callers.resolveReader(authorization), sandboxId.orEmpty())
            ?: return problem(
                HttpStatus.NOT_FOUND,
                "No worker identity has this sandbox id.",
                "Send the sandboxId that the call to issue the worker identity sent.",
            )
        return ResponseEntity.ok(WorkerIdentityLookupJson.of(view))
    }

    @PostMapping("/api/v1/worker-identities")
    fun issue(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @RequestBody body: WorkerIdentityBody,
    ): ResponseEntity<WorkerIdentityJson> {
        val caller = callers.resolve(authorization)
        checkBody(body)
        val outcome = service.issue(caller, body.toRequest())
        val status = if (outcome.created) HttpStatus.CREATED else HttpStatus.OK
        return ResponseEntity.status(status).body(WorkerIdentityJson.of(WorkerIdentityView(outcome.identity, WorkerIdentityState.ACTIVE)))
    }

    @GetMapping("/api/v1/worker-identities/{workerIdentityId}")
    fun read(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @PathVariable workerIdentityId: String,
    ): ResponseEntity<*> {
        val view = service.read(callers.resolve(authorization), workerIdentityId)
            ?: return problem(
                HttpStatus.NOT_FOUND,
                "No worker identity has the id `$workerIdentityId`.",
                "Send the workerIdentityId that the issue call returned.",
            )
        return ResponseEntity.ok(WorkerIdentityJson.of(view))
    }

    @DeleteMapping("/api/v1/worker-identities/{workerIdentityId}")
    fun revoke(
        @RequestHeader(HttpHeaders.AUTHORIZATION, required = false) authorization: String?,
        @PathVariable workerIdentityId: String,
    ): ResponseEntity<Void> {
        service.revoke(callers.resolve(authorization), workerIdentityId)
        return ResponseEntity.noContent().build()
    }

    @ExceptionHandler(WorkerIdentityRefused::class)
    fun refused(error: WorkerIdentityRefused): ResponseEntity<ProblemDetail> =
        problem(
            HttpStatus.valueOf(error.code.status),
            error.message.orEmpty(),
            fixFor(error.code),
            code = error.code.name,
            retryable = error.code.retryable,
        )

    @ExceptionHandler(InvalidWorkerIdentityBody::class)
    fun invalidBody(error: InvalidWorkerIdentityBody): ResponseEntity<ProblemDetail> =
        problem(HttpStatus.BAD_REQUEST, error.detail, error.fix)

    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun unreadableBody(error: HttpMessageNotReadableException): ResponseEntity<ProblemDetail> {
        val field = (error.cause as? JacksonException)?.path?.firstOrNull()?.propertyName
            ?: return problem(
                HttpStatus.BAD_REQUEST,
                "The body is not a JSON object.",
                "Send a JSON object with sandboxId, suborg, product, lane, idea, requestedBy, egress, secrets and expiresAt.",
            )
        return problem(
            HttpStatus.BAD_REQUEST,
            "The field `$field` is missing, or it cannot be read as the type that the contract states.",
            typeFixFor(field),
        )
    }

    private fun typeFixFor(field: String): String =
        when (field) {
            "expiresAt" -> "Send `expiresAt` as an ISO 8601 instant in UTC, such as 2026-12-22T12:00:00Z."
            "egress", "secrets" -> "Send `$field` as a JSON list of names, each name a JSON string."
            else -> "Send `$field` as a JSON string."
        }

    private fun checkBody(body: WorkerIdentityBody) {
        val texts = mapOf(
            "sandboxId" to body.sandboxId,
            "suborg" to body.suborg,
            "product" to body.product,
            "lane" to body.lane,
            "idea" to body.idea,
            "requestedBy" to body.requestedBy,
        ) + (body.role?.let { mapOf("role" to it) } ?: emptyMap())
        texts.forEach { (field, value) ->
            if (!TEXT_PATTERN.matches(value)) {
                badRequest(
                    "The field `$field` is empty, longer than $MAX_TEXT_LENGTH characters, or has a character that is not allowed.",
                    "Send `$field` as 1 to $MAX_TEXT_LENGTH letters, digits, `.`, `_`, `:`, `/` or `-`, starting with a letter or a digit.",
                )
            }
        }
        checkNames("egress", body.egress)
        checkNames("secrets", body.secrets)
    }

    private fun checkNames(field: String, names: List<String?>) {
        if (names.size > MAX_NAMES) {
            badRequest(
                "The list `$field` has ${names.size} names. A list holds at most $MAX_NAMES names.",
                "Send at most $MAX_NAMES names in `$field`, and ask for a second worker identity for the rest.",
            )
        }
        if (names.distinct().size != names.size) {
            badRequest(
                "The list `$field` names one name twice.",
                "Send each name in `$field` once.",
            )
        }
        names.forEach { name ->
            if (name == null || !NAME_PATTERN.matches(name)) {
                badRequest(
                    "A name in `$field` is missing or does not match the name pattern.",
                    "Send names of 1 to 63 lowercase letters, digits and `-`, with no `-` at either end.",
                )
            }
        }
    }

    private fun badRequest(detail: String, fix: String): Nothing {
        throw InvalidWorkerIdentityBody(detail, fix)
    }

    private fun WorkerIdentityBody.toRequest(): WorkerIdentityRequest =
        WorkerIdentityRequest(
            sandboxId = sandboxId,
            suborg = suborg,
            product = product,
            lane = lane,
            idea = idea,
            requestedBy = requestedBy,
            role = role,
            egress = egress.filterNotNull().toSet(),
            secrets = secrets.filterNotNull().toSet(),
            expiresAt = expiresAt,
        )

    private fun fixFor(code: RefusalCode): String =
        when (code) {
            RefusalCode.NO_VALID_TOKEN -> "Send the header `Authorization: Bearer <token>`, with a token of the realm platform for the audience `grants`. Each call needs the claim `azp`. Only issue, revoke and read by id also need the claim `kore_suborg`."
            RefusalCode.KEY_SET_UNREACHABLE -> "Send the call again. If it fails again, ask the owner of Grants to check that Grants reaches `grants.worker-identity.caller-tokens.jwk-set-uri`."
            RefusalCode.APPROVALS_OUT_OF_DATE -> "Send the call again. If it fails again, ask the owner of Grants to finish the rollout of the new version."
            RefusalCode.CALLER_NOT_LISTED -> "Send the call from a client on the list `grants.worker-identity.issuing-clients`, or ask the owner of Grants to add the client to that list."
            RefusalCode.READER_NOT_LISTED -> "Send the call from a client on the list `grants.worker-identity.sandbox-reading-clients`, or ask the owner of Grants to add the client to that list."
            RefusalCode.BODY_NOT_THE_CALLER -> "Send `requestedBy` as the `azp` of your token and `suborg` as its `kore_suborg` claim."
            RefusalCode.INVALID_SANDBOX_ID -> "Send a sandbox id that is not blank and has no control character."
            RefusalCode.INVALID_EXPIRY -> "Send an expiresAt after now and at most 24 hours after now."
            RefusalCode.SANDBOX_ENDED -> "Start a sandbox with a new sandbox id."
            RefusalCode.SANDBOX_CONFLICT -> "Send the same body as the first request, or use a new sandbox id."
            RefusalCode.GRANT_NOT_APPROVED -> "Ask a person to approve the name for the suborg, or remove the name from the request."
        }

    private fun problem(
        status: HttpStatus,
        detail: String,
        fix: String,
        code: String? = null,
        retryable: Boolean = false,
    ): ResponseEntity<ProblemDetail> {
        val body = ProblemDetail.forStatusAndDetail(status, detail)
        body.type = URI.create("/problems/${status.reasonPhrase.lowercase().replace(' ', '-')}")
        body.title = status.reasonPhrase
        body.setProperty("fix", fix)
        body.setProperty("retryable", retryable)
        code?.let { body.setProperty("code", it) }
        return ResponseEntity.status(status).contentType(MediaType.APPLICATION_PROBLEM_JSON).body(body)
    }
}
