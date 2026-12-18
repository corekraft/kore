package dev.kore.flagger.api

import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

class ApiException(
    val status: HttpStatus,
    val code: String,
    override val message: String,
    val retry: Boolean = false,
    val detail: Map<String, Any?> = emptyMap(),
) : RuntimeException(message)

@RestControllerAdvice
class ApiErrors {
    @ExceptionHandler(ApiException::class)
    fun refuse(error: ApiException): ResponseEntity<Map<String, Any?>> =
        ResponseEntity.status(error.status).body(
            linkedMapOf("code" to error.code, "message" to error.message, "retry" to error.retry, "detail" to error.detail),
        )
}
