package dev.kore.agentruntime.api

import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.IdentityRefused
import dev.kore.agentruntime.sandbox.QuotaExceeded
import dev.kore.agentruntime.sandbox.SandboxActionFailed
import dev.kore.agentruntime.sandbox.SandboxActionUnavailable
import dev.kore.agentruntime.sandbox.SandboxNotHeld
import dev.kore.agentruntime.sandbox.SandboxExpired
import dev.kore.agentruntime.sandbox.SandboxNotFound
import dev.kore.agentruntime.sandbox.SandboxWaiting
import dev.kore.agentruntime.sandbox.WorkerNotRevoked
import dev.kore.agentruntime.sandbox.ShapeRefused
import dev.kore.agentruntime.sandbox.UnknownService
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

data class ApiError(val code: String, val message: String?, val retry: Boolean, val detail: Map<String, Any?>)

data class WaitingSandbox(val waitReason: String, val step: String = "waiting")

class CallerUnknown : RuntimeException(
    "The service cannot tell who calls, because no caller check is set. " +
        "Ask the owner of agent-runtime to add the caller check before you call this API.",
)

class FieldInvalid(val field: String, message: String) : RuntimeException(message)

class HolderForbidden(val holder: String, caller: String) : RuntimeException(
    "The caller is $caller, and a start for the holder $holder needs a steer grant, " +
        "which a start cannot take yet. Send $caller as holder.",
)

class RequestKeyHidden : RuntimeException(
    "The Idempotency-Key belongs to an agent sandbox that this caller cannot see. Send a new Idempotency-Key.",
)

@RestControllerAdvice(basePackageClasses = [ApiError::class])
class ApiErrors {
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
    fun requestKeyHidden(error: RequestKeyHidden): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "SANDBOX_NOT_FOUND", error, emptyMap())

    @ExceptionHandler
    fun sandboxNotFound(error: SandboxNotFound): ResponseEntity<ApiError> =
        refuse(HttpStatus.NOT_FOUND, "SANDBOX_NOT_FOUND", error, emptyMap())

    @ExceptionHandler
    fun sandboxExpired(error: SandboxExpired): ResponseEntity<ApiError> =
        refuse(HttpStatus.GONE, "SANDBOX_EXPIRED", error, emptyMap())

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
    fun identityRefused(error: IdentityRefused): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, error.code, error, emptyMap())

    @ExceptionHandler
    fun workerNotRevoked(error: WorkerNotRevoked): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "WORKER_NOT_REVOKED", error, mapOf("id" to error.id), retry = true)

    @ExceptionHandler
    fun callerUnknown(error: CallerUnknown): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNAUTHORIZED, "CALLER_UNKNOWN", error, emptyMap())

    @ExceptionHandler
    fun notTheHolder(error: NotTheHolder): ResponseEntity<ApiError> =
        refuse(HttpStatus.FORBIDDEN, "NOT_THE_HOLDER", error, emptyMap())

    @ExceptionHandler
    fun notHeld(error: SandboxNotHeld): ResponseEntity<ApiError> =
        refuse(HttpStatus.CONFLICT, "SANDBOX_NOT_HELD", error, mapOf("id" to error.id))

    @ExceptionHandler
    fun actionUnavailable(error: SandboxActionUnavailable): ResponseEntity<ApiError> =
        refuse(HttpStatus.UNPROCESSABLE_CONTENT, "ACTION_NOT_AVAILABLE", error, emptyMap())

    @ExceptionHandler
    fun actionFailed(error: SandboxActionFailed): ResponseEntity<ApiError> =
        refuse(HttpStatus.BAD_GATEWAY, "ACTION_FAILED", error, emptyMap(), retry = true)

    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun unreadableBody(): ResponseEntity<ApiError> = fieldInvalid(
        FieldInvalid(
            "body",
            "The body is not a start request. Send a JSON object with the strings suborg, lane, product, " +
                "idea and holder, and the boolean live. The list services, the string preset and the object " +
                "shape are optional. A shape has vcpu, memoryGiB, egress, secrets and timeLimitHours. No list holds a null.",
        ),
    )

    private fun refuse(
        status: HttpStatus,
        code: String,
        error: RuntimeException,
        detail: Map<String, Any?>,
        retry: Boolean = false,
    ): ResponseEntity<ApiError> = ResponseEntity.status(status).body(ApiError(code, error.message, retry, detail))
}
