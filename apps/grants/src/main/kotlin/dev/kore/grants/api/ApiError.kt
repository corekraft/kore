package dev.kore.grants.api

import dev.kore.grants.service.IdempotencyKeyReusedException
import dev.kore.grants.service.RequestStillPendingException
import dev.kore.grants.service.StaleVersionException
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.http.converter.HttpMessageNotReadableException
import org.springframework.web.bind.MissingRequestHeaderException
import org.springframework.web.bind.MissingServletRequestParameterException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import java.net.URI

class ApiException(
    val status: HttpStatus,
    override val message: String,
    val fix: String,
    val retryable: Boolean = false,
) : RuntimeException(message)

@RestControllerAdvice
class ApiErrors {
    @ExceptionHandler(ApiException::class)
    fun refuse(error: ApiException): ResponseEntity<ProblemDetail> =
        problem(error.status, error.message, error.fix, error.retryable)

    @ExceptionHandler(MissingRequestHeaderException::class)
    fun missingHeader(error: MissingRequestHeaderException): ResponseEntity<ProblemDetail> =
        problem(
            HttpStatus.BAD_REQUEST,
            "No header named `${error.headerName}` came with the call.",
            "Send the header `${error.headerName}`.",
        )

    @ExceptionHandler(MissingServletRequestParameterException::class)
    fun missingParameter(error: MissingServletRequestParameterException): ResponseEntity<ProblemDetail> =
        problem(
            HttpStatus.BAD_REQUEST,
            "No query value named `${error.parameterName}` came with the call.",
            "Send the query value `${error.parameterName}`, such as ?${error.parameterName}=<value>.",
        )

    @ExceptionHandler(HttpMessageNotReadableException::class)
    fun unreadableBody(): ResponseEntity<ProblemDetail> =
        problem(
            HttpStatus.BAD_REQUEST,
            "The body is not a valid grant request.",
            "Send a JSON body with caller, provider, component and scopes.",
        )

    @ExceptionHandler(NoSuchElementException::class)
    fun unknownId(error: NoSuchElementException): ResponseEntity<ProblemDetail> =
        problem(
            HttpStatus.NOT_FOUND,
            error.message ?: "No grant request has this id.",
            "List the grant requests of a provider to find an id.",
        )

    @ExceptionHandler(StaleVersionException::class)
    fun staleVersion(error: StaleVersionException): ResponseEntity<ProblemDetail> =
        problem(
            HttpStatus.PRECONDITION_FAILED,
            error.message ?: "The grant request changed after you read it.",
            "Read the grant request again, then send remove with the ETag that the read returns.",
            retryable = true,
        )

    @ExceptionHandler(IdempotencyKeyReusedException::class)
    fun reusedKey(error: IdempotencyKeyReusedException): ResponseEntity<ProblemDetail> =
        problem(
            HttpStatus.CONFLICT,
            error.message ?: "The Idempotency-Key was used for another grant request.",
            "Send a new Idempotency-Key for a new request.",
        )

    @ExceptionHandler(RequestStillPendingException::class)
    fun stillPending(error: RequestStillPendingException): ResponseEntity<ProblemDetail> =
        problem(
            HttpStatus.CONFLICT,
            error.message ?: "The grant request is still being granted.",
            "Send create with the same Idempotency-Key to finish the request, then send remove.",
        )

    private fun problem(
        status: HttpStatus,
        detail: String,
        fix: String,
        retryable: Boolean = false,
    ): ResponseEntity<ProblemDetail> {
        val body = ProblemDetail.forStatusAndDetail(status, detail)
        body.type = URI.create("/problems/${status.reasonPhrase.lowercase().replace(' ', '-')}")
        body.title = status.reasonPhrase
        body.setProperty("fix", fix)
        body.setProperty("retryable", retryable)
        return ResponseEntity.status(status).contentType(MediaType.APPLICATION_PROBLEM_JSON).body(body)
    }
}
