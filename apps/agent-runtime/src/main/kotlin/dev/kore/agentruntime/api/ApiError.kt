package dev.kore.agentruntime.api

import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.AuditNotWritten
import dev.kore.agentruntime.sandbox.IdentityRefused
import dev.kore.agentruntime.sandbox.NotMarkedForAPerson
import dev.kore.agentruntime.sandbox.PersonTerminalOpen
import dev.kore.agentruntime.sandbox.QuotaExceeded
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxExpired
import dev.kore.agentruntime.sandbox.SandboxMarked
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxNotHeld
import dev.kore.agentruntime.sandbox.RequestKeyRefused
import dev.kore.agentruntime.sandbox.SandboxWaiting
import dev.kore.agentruntime.sandbox.ShapeRefused
import dev.kore.agentruntime.sandbox.SignInChanged
import dev.kore.agentruntime.sandbox.TerminalsFull
import dev.kore.agentruntime.sandbox.UnknownService
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxNotHeld
import dev.kore.agentruntime.sandbox.NotMarkedForAPerson
import dev.kore.agentruntime.sandbox.PersonTerminalOpen
import dev.kore.agentruntime.sandbox.RequestKeyRefused
import dev.kore.agentruntime.sandbox.TerminalsFull
import jakarta.servlet.http.HttpServletRequest
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException

data class ApiError(val code: String, val message: String?, val retry: Boolean, val detail: Map<String, Any?>)

data class WaitingSandbox(val waitReason: String, val step: String = "waiting")

class CallerUnknown(message: String, val retry: Boolean = false) : RuntimeException(message)

class FieldInvalid(val field: String, message: String) : RuntimeException(message)

class HolderForbidden(val holder: String, caller: String) : RuntimeException(
    "The caller is $caller, and a start for the holder $holder needs a steer grant, " +
        "which a start cannot take yet. Send $caller as holder.",
)

class StartsOff : RuntimeException(
    "The flag $SANDBOX_API is off for this caller, so no agent sandbox starts. " +
        "Ask the owner of agent-runtime to turn the flag on. You can still get, list and stop agent sandboxes.",
)

class RequestKeyHidden : RuntimeException(
    "The Idempotency-Key belongs to an agent sandbox that this caller cannot see. Send a new Idempotency-Key.",
)

private const val NOT_DONE = "The sandbox cluster did not do the call"
private const val ASK_OWNER = "ask the owner of agent-runtime; the service log names the cause."
private const val SEND_AGAIN = "$NOT_DONE. Send the call again. If it fails again, $ASK_OWNER"
private const val DO_NOT_SEND_AGAIN = "$NOT_DONE, and the same call gets the same answer. " +
    "Ask the owner of agent-runtime; the service log names the cause. " +
    "If the list of agent sandboxes shows one that you do not want, stop it."

private const val MAY_HAVE_RUN = "The sandbox cluster did not confirm the command, and it may have run. " +
    "Look at its effect before you send it again; the service log names the cause."
private const val NOT_A_COMMAND = "The body is not a command request. Send a JSON object with the string " +
    "command, such as {\"command\": \"uname -a\"}."
private const val NOT_A_START =
    "The body is not a start request. Send a JSON object with the strings suborg, lane, product, " +
        "idea and holder, and the boolean live. The boolean signIn, the list services, the string preset " +
        "and the object shape are optional. A shape has vcpu, memoryGiB, egress, secrets and timeLimitHours. No list holds a null."

@RestControllerAdvice(basePackageClasses = [ApiError::class])
class ApiErrors {
    private val log = LoggerFactory.getLogger(ApiErrors::class.java)

    @ExceptionHandler
    fun quotaExceeded(error: QuotaExceeded): ResponseEntity<ApiError> = refuse(
        HttpStatus.TOO_MANY_REQUESTS,
        "QUOTA_EXCEEDED",
        error,
        mapOf("suborg" to error.suborg, "quota" to error.quota),
    )

    @ExceptionHandler
    fun holderForbidden(error: HolderForbidden): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "HOLDER_FORBIDDEN", error, mapOf("holder" to error.holder))

    @ExceptionHandler
    fun startsOff(error: StartsOff): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "STARTS_OFF", error, mapOf("flag" to SANDBOX_API))

    @ExceptionHandler
    fun actionFailed(error: SandboxActionFailed): ResponseEntity<ApiError> {
        log.warn("The sandbox cluster did not do a call: {}", error.withoutOutput)
        if (error.mayHaveRun) {
            val unsure = SandboxActionFailed(MAY_HAVE_RUN)
            return refuse(HttpStatus.BAD_GATEWAY, "ACTION_FAILED", unsure, emptyMap(), retry = false)
        }
        val left = error.leftBehind
        val next = when {
            left != null -> "$NOT_DONE, and it did not confirm that it removed the agent sandbox $left. " +
                "Stop the agent sandbox $left, then $ASK_OWNER"
            error.retry -> SEND_AGAIN
            else -> DO_NOT_SEND_AGAIN
        }
        val detail = if (left == null) emptyMap() else mapOf("id" to left)
        return refuse(HttpStatus.BAD_GATEWAY, "ACTION_FAILED", SandboxActionFailed(next), detail, retry = error.retry)
    }

    @ExceptionHandler
    fun notTheHolder(error: NotTheHolder): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "NOT_THE_HOLDER", error, emptyMap())

    @ExceptionHandler
    fun personNotAllowed(error: PersonNotAllowed): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "PERSON_NOT_ALLOWED", error, emptyMap())

    @ExceptionHandler
    fun personRefused(error: PersonRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "PERSON_REFUSED", error, emptyMap())

    @ExceptionHandler
    fun notMarkedForAPerson(error: NotMarkedForAPerson): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "SANDBOX_NOT_MARKED", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun personTerminalOpen(error: PersonTerminalOpen): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "PERSON_TERMINAL_OPEN", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun auditNotWritten(error: AuditNotWritten): ResponseEntity<ApiError> =
        refuse(HttpStatus.SERVICE_UNAVAILABLE, "AUDIT_NOT_WRITTEN", error, emptyMap())

    @ExceptionHandler
    fun sandboxMarked(error: SandboxMarked): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "SANDBOX_MARKED", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun notHeld(error: SandboxNotHeld): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "SANDBOX_NOT_HELD", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun requestKeyRefused(error: RequestKeyRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "REQUEST_KEY_CONFLICT", error, emptyMap())

    @ExceptionHandler
    fun personNotAllowed(error: PersonNotAllowed): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "PERSON_NOT_ALLOWED", error, emptyMap())

    @ExceptionHandler
    fun personRefused(error: PersonRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "PERSON_REFUSED", error, emptyMap())

    @ExceptionHandler
    fun notMarkedForAPerson(error: NotMarkedForAPerson): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "SANDBOX_NOT_MARKED", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun personTerminalOpen(error: PersonTerminalOpen): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "PERSON_TERMINAL_OPEN", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun auditNotWritten(error: AuditNotWritten): ResponseEntity<ApiError> =
        refuse(HttpStatus.SERVICE_UNAVAILABLE, "AUDIT_NOT_WRITTEN", error, emptyMap())

    @ExceptionHandler
    fun terminalsFull(error: TerminalsFull): ResponseEntity<ApiError> =
        refuse(HttpStatus.TOO_MANY_REQUESTS, "TERMINALS_FULL", error, mapOf("limit" to error.limit), retry = true)

    @ExceptionHandler
    fun actionUnavailable(error: SandboxActionUnavailable): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, "ACTION_NOT_AVAILABLE", error, emptyMap())

    @ExceptionHandler
    fun terminalsFull(error: TerminalsFull): ResponseEntity<ApiError> =
        refuse(HttpStatus.TOO_MANY_REQUESTS, "TERMINALS_FULL", error, mapOf("limit" to error.limit), retry = true)

    @ExceptionHandler
    fun requestKeyHidden(error: RequestKeyHidden): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "SANDBOX_NOT_FOUND", error, emptyMap())

    @ExceptionHandler
    fun sandboxNotFound(error: SandboxNotFound): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "SANDBOX_NOT_FOUND", error, emptyMap())

    @ExceptionHandler
    fun sandboxExpired(error: SandboxExpired): ResponseEntity<ApiError> =
        refuse(HttpStatus.GONE, "SANDBOX_EXPIRED", error, emptyMap())

    @ExceptionHandler
    fun notANumber(error: MethodArgumentTypeMismatchException): ResponseEntity<ApiError> = fieldInvalid(
        FieldInvalid(error.name, "The query parameter ${error.name} is not a whole number. Send a whole number."),
    )

    @ExceptionHandler
    fun fieldInvalid(error: FieldInvalid): ResponseEntity<ApiError> =
        refuse(HttpStatus.BAD_REQUEST, "FIELD_INVALID", error, mapOf("field" to error.field))

    @ExceptionHandler
    fun unknownService(error: UnknownService): ResponseEntity<ApiError> =
        refuse(HttpStatus.BAD_REQUEST, "UNKNOWN_SERVICE", error, mapOf("service" to error.service))

    @ExceptionHandler
    fun shapeRefused(error: ShapeRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, error.refusal.code, error, emptyMap())

    @ExceptionHandler
    fun archiveNotConfirmed(error: ArchiveNotConfirmed): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "ARCHIVE_NOT_CONFIRMED", error, mapOf("id" to error.id), retry = true)

    @ExceptionHandler
    fun sandboxWaiting(waiting: SandboxWaiting): ResponseEntity<WaitingSandbox> =
        ResponseEntity.status(HttpStatus.ACCEPTED).body(WaitingSandbox(waiting.reason))

    @ExceptionHandler
    fun admissionRefused(error: AdmissionRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, error.code, error, emptyMap())

    @ExceptionHandler
    fun callerUnknown(error: CallerUnknown): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNAUTHORIZED, "CALLER_UNKNOWN", error, emptyMap(), retry = error.retry)

    @ExceptionHandler
    fun identityRefused(error: IdentityRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, error.code, error, emptyMap())

    @ExceptionHandler
    fun workerNotRevoked(error: WorkerNotRevoked): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORKER_NOT_REVOKED", error, mapOf("id" to error.id), retry = true)

    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun unreadableBody(request: HttpServletRequest): ResponseEntity<ApiError> = fieldInvalid(
        FieldInvalid("body", if (request.requestURI.endsWith("/commands")) NOT_A_COMMAND else NOT_A_START),
    )

    @ExceptionHandler
    fun notANumber(error: MethodArgumentTypeMismatchException): ResponseEntity<ApiError> = fieldInvalid(
        FieldInvalid(error.name, "The query parameter ${error.name} is not a whole number. Send a whole number."),
    )

    private fun refuse(
        status: HttpStatus,
        code: String,
        error: RuntimeException,
        detail: Map<String, Any?>,
        retry: Boolean = false,
    ): ResponseEntity<ApiError> = ResponseEntity.status(status).body(ApiError(code, error.message, retry, detail))
}
